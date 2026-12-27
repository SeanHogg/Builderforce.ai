/**
 * What the kernel does with a turn that ended WITHOUT calling a tool: whether it is the answer, or the run goes on. Split out of
 * `kernelHooks.ts` (PRD 35 §5 rule 4): the WHEN is the kernel's, every judgement (a live child, a stall, an owed sign-off) is a
 * policy module's. Never branches on `RunPolicy.entryPoint`.
 *
 * A turn the run does NOT accept is sent back: what the model said joins the transcript as its own row, then the correction. The
 * surface is told first (`DeliveryLedger.sentBack`), so what the person already watched stream in is kept as its own durable block
 * and the next turn's stream cannot erase it.
 */

import type { LoopHooks, LoopTurn, NoToolCallsDecision } from "@builderforce/agent-loop";

import type { RunMessage, RunPart } from "./contract.js";
import type { StallDecision } from "./policy/hooks.js";
import type { PolicyContext } from "./policy/index.js";
import { emit } from "./runContext.js";
import { LINKED_WORK_OPEN } from "./policy/finish/index.js";
import { improvementBlock } from "./policy/verify/improvement.js";
import { missingSpecEvidence, specUnverifiedReason } from "./policy/verify/specValidation.js";
import type { KernelRun } from "./kernelHooks.js";
import { continuesTruncated, TRUNCATED_CONTINUE_DIRECTIVE, TRUNCATED_FINAL_CONTINUE_DIRECTIVE } from "./runRetry.js";
import { INVALID_BLOCKER_TURN, REPORT_BLOCKER_TOOL } from "./policy/guards/forced/blocker.js";

type JoinedSteer = { text: string; parts: RunPart[] };
type StepAt = { step: number; stepInCall: number };

/** What the hook reads of the kernel's other parts: the policy context at a step, the transcript, and the steering takers. */
export interface NoToolCallsDeps {
  contextAt(step: number, turn: number): PolicyContext;
  append(...rows: RunMessage[]): void;
  takeSteers(ctx: StepAt): Promise<"none" | "stop" | "applied">;
  takeJoined(ctx: { step: number }): Promise<"none" | "stop" | JoinedSteer>;
  takeFollowUps(ctx: { step: number }): Promise<boolean>;
  verifyBlock(ctx: PolicyContext): Promise<string | null>;
}

/**
 * Whether the turn just completed was a text reply the output limit cut short that the kernel continues (PRD 51): within the shared
 * retry budget, no person's steer pending, and a step left to run it in. The no-tool-calls hook acts on it; `afterTurn` reads it too,
 * so a truncated A3 final turn keeps the guards' finish due and its continuation is a final (tool-less) turn as well.
 */
export function truncatedReplyContinues(run: KernelRun, at: StepAt): boolean {
  return !run.watch.hasInterrupt?.() && run.hasStepAfter(at) && continuesTruncated(run.facts, run.facts.interruption, run.selection?.final === true);
}

export function noToolCallsHook(run: KernelRun, deps: NoToolCallsDeps): NonNullable<LoopHooks<RunMessage>["onNoToolCalls"]> {
  const { input, hooks } = run;
  const { ports, policy } = input;
  const { append } = deps;

  /** The turn goes on: tell the surface what the model said (as its own block, or as the reply it was) before the rows join the transcript. */
  const sentBack = async (step: number, content: string, kept: "block" | "reply" | "settled" = "block"): Promise<void> => {
    await ports.delivery?.sentBack?.({ step, content, kept });
  };

  /**
   * Send a turn back instead of accepting it: what the model said stays in the
   * transcript as its own row, then the correction — so the next turn reads both, never
   * two user rows in a row with the model's words lost.
   */
  const requeue = async (pctx: PolicyContext, step: number, said: string, note: string, kept: "block" | "reply" = "block", parts: readonly RunPart[] = [], tell = true): Promise<void> => {
    if (tell) await sentBack(step, said, kept);
    // A surface that settles a reply itself has the model's row read as that reply (an empty turn is its placeholder).
    const quoted = kept === "reply" && ports.delivery?.owns?.settle && hooks.stall.settle ? hooks.stall.settle(pctx, said) : said;
    if (quoted.trim() || ports.delivery?.stall?.quoteEmpty) append({ role: "assistant", content: quoted, ...run.turnNative });
    append({ role: "user", content: note, ...(parts.length > 0 ? { parts: [...parts] } : {}) });
  };

  async function handleStall(stalled: StallDecision, pctx: PolicyContext, ctx: StepAt, turn: LoopTurn): Promise<NoToolCallsDecision> {
    // The surface keeps what the model said BEFORE the stall is recorded: the step that says the turn was sent back follows the turn it is
    // about in the chat (a re-prompt or a failover keeps it; a stall with nothing left to try settles the run on it).
    if (stalled.action === "steer" || stalled.action === "escalate") await sentBack(ctx.step, turn.content, stalled.action === "escalate" ? "reply" : "block");
    else if (stalled.action === "pause" && policy.stallExhausted === "settle") await sentBack(ctx.step, turn.content, "settled");
    await emit(ports.events, { kind: "stall.recovered", step: ctx.step, action: stalled.action, ...(stalled.note ? { note: stalled.note } : {}), ...(stalled.detail ? { detail: stalled.detail } : {}) });
    if (stalled.action === "pause") {
      const notice = stalled.note ?? "paused";
      // A surface that lands runs ends it with what it said and why it stopped (a finish, not a failure — whatever it
      // committed still ships); any other stops it unfinished.
      if (policy.stallExhausted === "finish") return { action: "finish", output: turn.content.trim() ? `${turn.content}\n\n${notice}` : notice };
      // A conversation that shows the model's own reply and the reason beside it settles on what the model said, shaped as any accepted
      // answer is; the notice is on the `stall.recovered` event the surface renders.
      if (policy.stallExhausted === "settle") {
        const settled = hooks.stall.settle ? hooks.stall.settle(pctx, turn.content) : turn.content;
        if (settled.trim()) append({ role: "assistant", content: settled, ...run.turnNative });
        return { action: "finish", output: settled };
      }
      // A surface whose conversation outlives the run records why it produced nothing: the notice joins the transcript.
      if (policy.stallExhausted === "note") await requeue(pctx, ctx.step, turn.content, notice);
      return { action: "stop", ok: false, output: notice, finished: true };
    }
    if (stalled.action === "fail") {
      return { action: "stop", ok: false, output: stalled.note ?? "failed", finished: true };
    }
    if (stalled.action === "settle") {
      // The ladder ended the run on an answer of its own (a shortfall, a build never written).
      const answer = stalled.note ?? "";
      if (answer.trim()) append({ role: "assistant", content: answer });
      return { action: "finish", output: answer };
    }
    // A model that stalled out and was handed over is a reply the person read; any other correction keeps what it said as a block.
    const kept = stalled.action === "escalate" ? "reply" : "block";
    if (stalled.rows) append(...stalled.rows);
    else await requeue(pctx, ctx.step, turn.content, stalled.note ?? "Continue: do the work, do not describe it.", kept, [], false);
    return { action: "continue" };
  }

  // The same rule applies before judgment and after a potentially asynchronous verdict.
  async function joinedReply(joined: "stop" | JoinedSteer,
    pctx: PolicyContext, step: number, content: string): Promise<NoToolCallsDecision> {
    if (joined === "stop") return { action: "stop", ok: false, output: "cancelled", finished: true };
    await requeue(pctx, step, content, joined.text, "block", joined.parts);
    return { action: "continue" };
  }

  return async (ctx, turn) => {
    // A turn with no tool calls is the model's answer — unless the stall policy says it
    // is narration, or the run may not settle yet.
    const pctx = deps.contextAt(ctx.step, ctx.stepInCall);
    pctx.content = turn.content;
    pctx.served = { ...(run.facts.model ? { model: run.facts.model } : {}), ...(run.facts.interruption ? { interruption: run.facts.interruption } : {}) };
    const judged = ports.delivery?.judged?.(turn.content);
    if (judged !== undefined) pctx.judged = judged;
    // A surface that judges a stall against the menu the turn advertised, not everything it could run, says so (`DeliveryLedger.stall.menu`).
    // A3's final turn offered NO tools on purpose: it is judged against that empty menu, and never as a stall — a nudge or a forced
    // tool choice would hand the tools back to a run whose work is done and verified. A surface's own final menu (`TurnMenu.final`) is
    // judged the same way: no delivery rung sends its report back to a turn that offered nothing to act with.
    const finalTurn = run.selection?.final === true;
    if (finalTurn) pctx.tools = [];
    else if (ports.delivery?.stall?.menu && run.selection?.tools) pctx.tools = [...run.selection.tools];
    // A FINISHING run ("make no more changes and run nothing") is never sent back for more work by a delivery rung: its record turns
    // and its final report alike are judged by narration alone, and the surface is told what the rungs skipped when it is accepted.
    const finishing = hooks.guards.isFinishing?.(pctx) === true;
    if (finishing) pctx.finishing = true;
    // What the person (or a child) steered in while this turn was written comes first, before any judgement of the turn: a surface that
    // says so (`stall.steersFirst`) never spends a gate or a re-prompt on a turn a steer has already outdated, nor strands the steer.
    const steersFirst = ports.delivery?.stall?.steersFirst === true;
    if (steersFirst) {
      const joined = await deps.takeJoined(ctx);
      if (joined !== "none") return joinedReply(joined, pctx, ctx.step, turn.content);
    }
    // An owner never ends with children still working: their reports would strand.
    const children = await hooks.finish.liveChildren?.(pctx);
    if (children) {
      await requeue(pctx, ctx.step, turn.content, children);
      return { action: "continue" };
    }
    if (run.selection?.tools?.includes(REPORT_BLOCKER_TOOL)) {
      return { action: "stop", ok: false, output: INVALID_BLOCKER_TURN };
    }
    // A turn the person interrupted is not judged: what they steered in is taken first (below), so a steer is never lost to a stall
    // that ends the run, and never spends a re-prompt.
    const stalled = run.watch.hasInterrupt() || finalTurn ? undefined : await (hooks.stall.recoverAsync ? hooks.stall.recoverAsync(pctx) : hooks.stall.recover(pctx));
    if (stalled) return handleStall(stalled, pctx, ctx, turn);
    // A text reply the output limit cut short (PRD 51) is recovered by the kernel for EVERY surface: a surface whose ladder has its own
    // truncation rung acted above; for the rest the partial reply is kept as a block and the model is sent one directive per recovery, up to
    // `MAX_INTERRUPTED_RETRIES`; past that it settles exactly as before. Never while a person's steer is pending (the steer path takes
    // it), and only when the loop has another step to run. A FINAL turn (it offers no tools; its report is the answer) is continued too,
    // with another final turn: `truncatedReplyContinues` is also what keeps the guards' one-shot finish due in `afterTurn`, so the
    // continuation turn offers no tools either. It comes before the final turn's acceptance: a cut-off report is never accepted.
    if (truncatedReplyContinues(run, ctx)) {
      // The continuation of a final report is a final turn too, whoever made the first one final (guards, the surface, the forced ladder):
      // the next step carries that source, so a surface that does not mark its next menu final never hands the tools back.
      if (finalTurn) run.facts.finalContinue = run.selection?.finalBy;
      await requeue(pctx, ctx.step, turn.content, finalTurn ? TRUNCATED_FINAL_CONTINUE_DIRECTIVE : TRUNCATED_CONTINUE_DIRECTIVE);
      return { action: "continue" };
    }
    // A prose answer is a finish too: the sign-off a reviewer owes and the sub-agents
    // the user asked for hold it exactly as they hold the `finish` tool.
    const owed = hooks.finish.settleBlock(pctx);
    if (owed) await emit(ports.events, { kind: "finish.blocked", step: ctx.step, reason: "review_verdict_missing", block: owed, detail: { ...policy.signoff } });
    const block = owed ?? hooks.subagents.backstop(pctx);
    if (block) {
      await requeue(pctx, ctx.step, turn.content, block);
      return { action: "continue" };
    }
    const missing = improvementBlock(pctx.state);
    if (missing && (finalTurn || pctx.state.improvement?.prompted)) {
      return { action: "stop", ok: false, output: missing, finished: true };
    }
    if (missing) pctx.state.improvement = { ...pctx.state.improvement, prompted: true };
    if (missingSpecEvidence(pctx.state) && (finalTurn || pctx.state.specValidation?.prompted)) {
      return { action: "stop", ok: false, output: specUnverifiedReason(pctx.state), finished: true };
    }
    const verification = finalTurn ? null : await deps.verifyBlock(pctx);
    if (verification) {
      await emit(ports.events, { kind: "finish.blocked", step: ctx.step, reason: "verify", block: verification });
      await requeue(pctx, ctx.step, turn.content, verification);
      return { action: "continue" };
    }
    // …and so does work the run owns that is still open (its linked tickets): the model goes on executing instead of summarising
    // what is left. Never on A3's final turn — that turn offers no tools to do the work with.
    const open = finalTurn ? null : await hooks.finish.openWork?.(pctx);
    if (open) {
      await emit(ports.events, { kind: "finish.blocked", step: ctx.step, reason: LINKED_WORK_OPEN, block: open });
      await requeue(pctx, ctx.step, turn.content, open);
      return { action: "continue" };
    }
    const output = hooks.stall.settle ? hooks.stall.settle(pctx, turn.content) : turn.content;
    // Words that arrived while the verdict was being given: the turn is sent back with them, as the model wrote it (not as it was settled).
    if (steersFirst) {
      const joined = await deps.takeJoined(ctx);
      if (joined !== "none") return joinedReply(joined, pctx, ctx.step, turn.content);
    }
    if (output.trim()) append({ role: "assistant", content: output, ...run.turnNative });
    // A message steered in while this last turn was in flight is never lost (§6.3): the
    // run takes one more turn for it instead of finishing past it. What the model said stays as its own block.
    const late = await deps.takeSteers(ctx);
    if (late === "stop") return { action: "stop", ok: false, output: "cancelled", finished: true };
    // Follow-ups are consumed only when a steer hasn't already continued the run.
    if (late === "applied" || await deps.takeFollowUps(ctx)) {
      await sentBack(ctx.step, turn.content);
      return { action: "continue" };
    }
    // A final turn the ladder never judged is the run's answer: the surface is told, so it can record what it did not ask.
    if (finalTurn || finishing) await ports.delivery?.finalAccepted?.({ step: ctx.step, content: turn.content });
    return { action: "finish", output };
  };
}
