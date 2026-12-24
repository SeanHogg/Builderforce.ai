/**
 * runAgent — THE one agent (PRD 35 §3.2).
 *
 * One function drives every entry point. It builds the context pack once, asks the
 * kernel for a turn, dispatches the tools the model called through the surface's
 * capability provider, and stops when the model finishes, a gate blocks it, a human
 * is asked, the step budget yields, or the run fails. Everything a surface does
 * differently arrives through the PORTS it supplies and the POLICY hooks composed
 * from `policy/*` — this file never branches on `RunPolicy.entryPoint`.
 *
 * ── WHAT THIS FILE OWNS, AND WHAT IT DOES NOT ─────────────────────────────────
 * It owns the composition: the order the hooks run in, the transcript, the state
 * that crosses a step boundary, and the outcome. It does NOT own any behaviour a
 * workstream owns. Compaction, stall recovery, steering, asking a human, sub-agents,
 * the finish gates, the guards, verification, memory, the context pack's recall,
 * the tool catalog and the model policy are each a hook in `policy/`, and a
 * workstream changes the agent's behaviour by replacing its own folder — never by
 * editing this file.
 *
 * ── THE KERNEL ────────────────────────────────────────────────────────────────
 * `runAgentLoop` (`@builderforce/agent-loop`) is the one loop. This file is its only
 * importer outside the package that defines it — that is the whole point of PRD 35,
 * and `check:one-execution` enforces it. The kernel owns the skeleton (the budget,
 * the cancel check, argument parsing, the assistant and tool rows); this file owns
 * what a turn means.
 *
 * ── RESUME ────────────────────────────────────────────────────────────────────
 * A run's state is plain JSON. A cloud tick runs one step (`maxSteps: 1`), saves the
 * state and yields; the next tick resumes from it. The transcript holds only the
 * conversation (the per-turn context tail is rebuilt for each request from the pack
 * the state carries), so the same task run continuously and run one step at a time
 * sends the same requests and produces the same trace — the conformance suite proves it.
 *
 * No `node:*` imports, no DOM: this file is compiled into the Worker, the browser
 * and Node.
 */

import { runAgentLoop, type LoopResult } from "@builderforce/agent-loop";
import { reduceRunPolicy } from "@builderforce/run-policy";

import { RUN_CANCELLED_REASON, type ContextPack, type EventSink, type RunMessage, type RunOutcome, type RunState } from "./contract.js";
import { collectSpans, type SpanCollection } from "./telemetry/spanCollector.js";
import type { RunTally } from "./telemetry/runTally.js";
import { forgetFinishReason } from "./policy/finish/index.js";
import { forgetGuardsSession } from "./policy/guards/session.js";
import { composePolicyHooks } from "./policy/index.js";
import { turnRouting } from "./policy/model/index.js";
import { portInterruptWatch } from "./policy/steering/index.js";
import { announceRow, appendRows, currentView, emit, policyContext, type RunAgentInput } from "./runContext.js";
import { asMessages, freshState, planOpeningWork, newApprovalId } from "./runState.js";
import { causeOf, completeTurn, dispatchCall, forgetCause, isResumable, offeredSchemas } from "./runTurn.js";
import { SYNTHESIS_MAX_TOKENS, synthesizeFinal } from "./runSynthesis.js";
import { closingSections, tailTokens } from "./turnExtras.js";
import { grantedReply, holdTurn } from "./kernelBudget.js";
import { settleRequested } from "./kernelToolHooks.js";
import { nativeOfTurn, toolRow } from "./runRows.js";
import { settle } from "./runSettle.js";
import { kernelHooks, type KernelRun } from "./kernelHooks.js";
import { readOnlyPort } from "./kernelHelpers.js";
import { turnSizeOf } from "./policy/compaction/rows.js";
import { EMPTY_PACK, buildContextPack, openingRows } from "./turnContext.js";
import { beginWorkflowStage, measureWorkflow, measureWorkflowSync, workflowScope } from "./telemetry/workflowMetrics.js";
import { workflowHooks } from "./telemetry/workflowHooks.js";
import { localSpendMeter, usdBudget } from "./policy/budget/usd.js";
import { CacheServedStreak } from "./policy/tools/cacheServedStreak.js";

export type { RunAgentInput } from "./runContext.js";

/**
 * Drive one run to an outcome.
 *
 * The kernel owns the loop; this function owns the meaning of a turn. It asks the
 * model through the transport, dispatches each tool call through the registry (so
 * the capability gate is enforced at call time, not just at advertisement), and
 * asks each policy hook at the point the PRD names (`kernelHooks.ts`).
 */
export async function runAgent(input: RunAgentInput, checkpointSteps?: number): Promise<RunOutcome> {
  return runTick(input, prepareAgent(input), checkpointSteps);
}

/** The input with the run's own event sink (the host's, plus the span collector) in its ports. */
function withEvents(input: RunAgentInput, events: EventSink): RunAgentInput {
  return input.ports.events === events ? input : { ...input, ports: { ...input.ports, events } };
}

/**
 * Restore the state and bind policy for ONE tick, on every host alike: a durable host's resume and an in-process host's next tick
 * both run `start` and `compose`, so both record the same path and the same trace. The run's span collector wraps the sink FIRST,
 * so `start` and `compose` are collected too; `openRun` hands in the collection it already opened for `route`.
 *
 * `continuing` is the live state an in-process host's previous tick returned (`input.resume` is that object): the restored state is
 * written back INTO it, so every per-run cache keyed on the state object whose contents the checkpoint carries (read coverage, the
 * knowledge recorder) survives the tick boundary instead of being rebuilt per step, and every cache the checkpoint does NOT carry
 * is dropped ({@link continueState}). Its saved checkpoint is a separate snapshot (`checkpointSnapshot`).
 */
export function prepareAgent(raw: RunAgentInput, spans: SpanCollection = collectSpans(raw.ports.events, workflowScope(raw)), continuing?: RunState): PreparedAgent {
  const input = withEvents(raw, spans.events);
  const { ports, policy } = input;
  // A new invocation: the spans that close from here on are its own, even on the live state a non-terminal settle marked.
  spans.begin();
  const scope = workflowScope(input, input.resume?.step);
  const state = measureWorkflowSync(ports.events, scope, 'start', () => freshState(policy, input.resume));
  const hooks = measureWorkflowSync(ports.events, scope, 'compose', () => workflowHooks(composePolicyHooks(input.modules), input));
  const messages: RunMessage[] = input.resume ? asMessages(state.messages) : [];
  const live = continuing && continuing === input.resume ? continueState(continuing, state, messages) : { ...state, messages };
  spans.attach(live);
  return { state: live, hooks, events: spans.events };
}

/** The state one tick runs on: its transcript read as rows and its tally present. */
type LiveRunState = RunState & { messages: RunMessage[]; telemetry: RunTally };

/** What {@link prepareAgent} hands {@link runTick}. */
export interface PreparedAgent {
  state: LiveRunState;
  hooks: ReturnType<typeof workflowHooks>;
  events: EventSink;
}

/**
 * An in-process host's next tick continues its live state object (so the caches the checkpoint DOES carry, read coverage and the
 * knowledge recorder, are not rebuilt per step), written over with the restored state. Every per-state cache whose contents are
 * NOT in the checkpoint is dropped here, so the tick sees exactly what a durable resume of that checkpoint would see.
 */
function continueState(continuing: RunState, restored: RunState & { telemetry: RunTally }, messages: RunMessage[]): LiveRunState {
  forgetFinishReason(continuing);
  forgetGuardsSession(continuing);
  return Object.assign(continuing, restored, { messages });
}

export async function runTick(raw: RunAgentInput, prepared: PreparedAgent, checkpointSteps?: number): Promise<RunOutcome> {
  const input = withEvents(raw, prepared.events);
  const { task, policy, ports, signal } = input;
  const { state, hooks } = prepared;
  // The live state continues across an invocation's ticks; a resumable exception is the tick's own, as it is after a JSON resume.
  forgetCause(state);
  const scope = workflowScope(input, state.step);
  if (state.pipeline === undefined && input.pipeline !== undefined) state.pipeline = input.pipeline;
  // The run's counters live on its state, so a resumed tick adds to what earlier ticks counted.
  const tally = state.telemetry;
  const offered = offeredSchemas(ports, { rungs: state.stall?.rungs ?? {} }, task.dispatch);
  // The pack is built ONCE, before turn 1, and carried in the state: a resumed tick
  // renders the same per-turn context tail from it rather than rebuilding (or losing) it.
  let pack: ContextPack = state.context ?? EMPTY_PACK;
  let transcript = state.messages;
  if (!input.resume) {
    measureWorkflowSync(ports.events, scope, 'work', () => planOpeningWork(state, task),
      (work) => ({ assigned: work.length, criteria: work.reduce((n, item) => n + item.criteria.length, 0) }));
    // Render governing instructions before the host's prepared history or the fresh task.
    transcript = measureWorkflowSync(ports.events, scope, 'opening', () => openingRows(task, policy.approvalGates), (rows) => ({ messages: rows.length }));
    state.messages = transcript;
    pack = await measureWorkflow(ports.events, { ...scope, operation: 'context_pack' }, 'opening', () => buildContextPack(input, hooks, state, offered), undefined, input.signal);
    state.context = pack;
  }

  // The surface may read the model policy from the live run (and advance it) - handed over once, before the first turn.
  ports.attach?.({
    policy: () => state.model,
    report: (event) => (state.model = reduceRunPolicy(state.model, event)),
    ask: (hasTools) => turnRouting(state.model, hasTools),
  });

  // The opening events of a run, emitted exactly once — when the run actually starts. A
  // resumed tick is not a start: it continues from the saved state and the trace must
  // read as one run, not as one run per tick. The model preflight answers before turn 1.
  if (!input.resume) {
    await emit(ports.events, { kind: "run.started", step: state.step });
    if (state.pipeline) await emit(ports.events, { kind: "run.routed", step: state.step, route: state.pipeline.route, score: state.pipeline.score });
    // A deterministic answer found before any model call (a PreFetch tool reply) settles the run: no model is asked.
    const reply = pack.answer
      ? { text: pack.answer, source: "context_pack" as const }
      : ports.context.prefetch !== false && hooks.context.openingAnswer?.(task, pack, ports.context.recalledTexts);
    if (reply && !input.signal?.aborted && !state.work?.length && !state.specValidation) {
      const { text: answer, source } = reply;
      appendRows(input, transcript, { role: "assistant", content: answer });
      state.messages = transcript;
      const answered = { ...scope, operation: `answered_${source}` as const, executor: `answered:${source}` };
      return measureWorkflow(ports.events, answered, 'outcome', () => settle(input, hooks, state, transcript, "finished", { output: answer }));
    }
    const openingContext = policyContext(input, state, currentView(transcript, offered), state.step, 0);
    const preflight = await hooks.model.preflight?.(openingContext);
    if (preflight) await emit(ports.events, preflight);
    // D1 + D2: a fresh run may start on a weaker model first (the guards decide; a surface with the lever off is unchanged).
    const seeded = await hooks.guards.seed?.(openingContext);
    if (seeded) state.model = seeded;
  }

  // The budget keeps its own copy of what it has said and REPLACES the state's record on each change: a saved checkpoint holds
  // the state's earlier record, which a later tick must never write into.
  const budget = usdBudget(policy.budgets.usd, ports.spend ?? localSpendMeter(), { ...state.budgetNotices }, (notices) => { state.budgetNotices = notices; });
  if (budget && !state.budgetNotices) state.budgetNotices = {};
  const run: KernelRun = {
    input,
    state,
    hooks,
    transcript,
    offered,
    pack,
    tally,
    watch: portInterruptWatch(ports.steering),
    // A checkpoint yields control to the host, but does not spend the remaining retry budget.
    hasStepAfter: (at) => at.step + 1 < (policy.budgets.steps ?? Number.POSITIVE_INFINITY)
      && (checkpointSteps !== undefined || at.stepInCall + 1 < (input.maxSteps ?? Number.POSITIVE_INFINITY)),
    turnContent: "",
    stopped: false,
    turnOpen: false,
    facts: { ...state.continuation, refused: false },
    cache: input.cacheStreak ?? new CacheServedStreak(state.reads.servedStreak),
    ...(budget ? { budget } : {}),
  };
  const isReadOnly = readOnlyPort(run);

  let loopResult: LoopResult;
  const kernelDone = beginWorkflowStage(ports.events, scope, 'kernel');
  try {
    loopResult = await runAgentLoop<RunMessage>({
      messages: transcript,
      // The kernel pushes rows in the agent's own shape — the SAME shape a requeue, an
      // answered ask and a steer push — so a saved and resumed transcript reads exactly
      // like a continuous one.
      codec: {
        assistant: (turn) => announceRow(input, {
          role: "assistant",
          content: turn.content ?? "",
          toolCalls: turn.toolCalls.map((call) => ({ id: call.id, name: call.name, arguments: call.arguments })),
          ...nativeOfTurn(turn.meta),
        }),
        tool: (call, result) => announceRow(input, toolRow(call.id, result, ports.platform?.verbatimText === true)),
      },
      ports: {
        complete: (ctx) => completeTurn(input, state, hooks, ctx, offered, transcript, pack, run.selection),
        dispatch: (call, ctx) => dispatchCall(input, state, call, run.watch, run.facts, ctx.step),
        ...(isReadOnly ? { isReadOnly } : {}),
      },
      hooks: kernelHooks(run),
      ...(state.failureStreak ? { initialFailureStreak: state.failureStreak } : {}),
      budget: { startStep: state.step, maxSteps: Math.min(input.maxSteps ?? Infinity, checkpointSteps ?? Infinity), ...(policy.budgets.steps !== undefined ? { stepCap: policy.budgets.steps } : {}) },
      ...(signal ? { signal } : {}),
      ...(input.pause ? { pause: input.pause } : {}),
    });
    kernelDone(loopResult.cancelled || signal?.aborted ? 'cancelled' : loopResult.finished && !loopResult.ok ? 'failed' : 'completed', { steps: loopResult.step - state.step, toolCalls: tally.toolCalls, toolErrors: tally.toolErrors, tokens: tally.tokens });
    // A Stop mid-batch ends the loop without `afterToolCalls`: what the step's calls claimed is settled here.
    await settleRequested(run, loopResult.step);
  } catch (err) {
    kernelDone(signal?.aborted ? 'cancelled' : 'failed');
    await settleRequested(run, state.step);
    // A turn that errored was never charged: its reservation on a shared ledger goes back. One abandoned by an abort while its
    // request was OUT may still be billed by the provider: that hold is charged as an estimate instead (`forfeit`), never silently returned.
    if (signal?.aborted && run.turnOpen) budget?.forfeit();
    else budget?.release();
    const reason = err instanceof Error ? err.message : String(err);
    return settle(input, hooks, state, transcript, "failed", { reason, ...(signal?.aborted || !isResumable(input, err) ? {} : { cause: err }) });
  }

  // The loop is over: a reservation no turn settled goes back to the shared ledger (a stop before the model was asked), or is
  // charged as an estimate when an abort cut off the request it was held for.
  if (signal?.aborted && run.turnOpen) budget?.forfeit();
  else budget?.release();
  run.turnOpen = false;
  state.step = loopResult.step;
  if (run.selection?.retried && run.selection.forced) state.retryForced = run.selection.forced;
  else delete state.retryForced;
  const { retries, finalTruncations, finalContinue } = run.facts;
  if (retries || finalTruncations || finalContinue) state.continuation = { retries, finalTruncations, finalContinue };
  else delete state.continuation;
  if (loopResult.failureStreak) state.failureStreak = loopResult.failureStreak;
  else delete state.failureStreak;
  state.reads = { ...state.reads, servedStreak: run.cache.state() };

  // A Stop, or a steered stop command: the run settles cancelled, with no further turn.
  if (run.stopped || loopResult.cancelled || signal?.aborted) {
    return settle(input, hooks, state, transcript, "failed", { reason: RUN_CANCELLED_REASON });
  }
  if (run.blocker) return settle(input, hooks, state, transcript, "failed", { reason: loopResult.output, blocker: run.blocker });
  if (loopResult.awaitingInput) {
    const approvalId = loopResult.awaitingInput.approvalId ?? newApprovalId(state);
    state.askedGates = [...state.askedGates, approvalId];
    return settle(input, hooks, state, transcript, "paused", { question: loopResult.awaitingInput.question, approvalId });
  }
  // A run that ended without an answer — a budget spent, a breaker tripped, a finish
  // with nothing to say — gets the ONE forced no-tools turn before it settles (§6.2).
  if (loopResult.exhausted || (loopResult.finished && loopResult.ok && !loopResult.output.trim())) {
    let output: string | null = null;
    // The forced turn is a model call like any other: it is held to the cap (and reserved on a shared ledger) first. A refused
    // one is never made - the run settles on the budget's own words, or on the exhausted reason below.
    const why = loopResult.exhausted && loopResult.exhaustedBy === "failures" ? { failureStreak: loopResult.failureStreak } : {};
    // The hold is sized to the closing turn: the transcript plus its closing prompt, and the reply it is capped to.
    const closing = hooks.stall.synthesis?.(policyContext(input, state, currentView(transcript, []), state.step, 0), why);
    const held = budget
      ? await holdTurn(budget, turnSizeOf({
        transcript,
        extra: closing ?? undefined,
        extraTokens: tailTokens(pack, { brief: null, sections: closingSections(input, state) }),
        maxOutputTokens: SYNTHESIS_MAX_TOKENS,
        conservative: true,
      }), signal)
      : undefined;
    // Cancelled while waiting for room: nothing was held, nothing was asked.
    if (held === "cancelled") return settle(input, hooks, state, transcript, "failed", { reason: RUN_CANCELLED_REASON });
    const refused = held;
    if (refused?.kind === "contain") {
      // The same event the main loop emits when it contains a run, so a refused closing turn is as visible as a refused one.
      await emit(ports.events, { kind: "budget.contained", step: state.step, spentMc: refused.spentMc, capMc: refused.capMc, unpricedCalls: refused.unpricedCalls, text: refused.text, blocker: refused.blocker });
      if (!loopResult.exhausted) return settle(input, hooks, state, transcript, "finished", { output: refused.text });
    } else {
      try {
        // A run the failure breaker stopped says so: the closing prompt names the streak (`StallStyle.failureSynthesis`).
        // A hold the ledger granted for a SHORTER reply is what the closing turn is capped to (the hold is that reply's worst case).
        output = await synthesizeFinal(input, state, hooks, transcript, pack, tally, closing, why, budget, Math.min(SYNTHESIS_MAX_TOKENS, grantedReply(held) ?? SYNTHESIS_MAX_TOKENS), offered);
      } catch (err) {
        // Whatever escaped the synthesis turn settles the run the way any other port exception does: the cause rides only when the
        // surface says it is resumable (`synthesizeFinal` rethrows only those); anything else fails the run terminal.
        if (signal?.aborted) budget?.forfeit();
        else budget?.release();
        return settle(input, hooks, state, transcript, "failed", { reason: err instanceof Error ? err.message : String(err), ...(isResumable(input, err) ? { cause: err } : {}) });
      }
      // The forced turn IS charged: `synthesizeFinal` settles its usage on the run's meter (`settleBudgetTurn`), which drops the hold
      // it placed. What is left to do is a hold no usage settled (the call failed or said nothing): it goes back, unless an abort cut
      // the request off mid-flight (`synthesizeFinal` answers null for that): then the provider may bill it, so it is forfeited.
      if (signal?.aborted) budget?.forfeit();
      else budget?.release();
    }
    if (output) return settle(input, hooks, state, transcript, "finished", { output });
  }
  if (loopResult.exhausted) {
    return settle(input, hooks, state, transcript, "failed", { reason: loopResult.exhaustedBy === "failures" ? "tool calls kept failing" : "step budget spent", exhausted: true, ...(loopResult.exhaustedBy === "failures" ? { failureStreak: loopResult.failureStreak } : {}) });
  }
  if (!loopResult.finished) {
    // The invocation's step budget yielded. The state is saved; the next tick resumes.
    return settle(input, hooks, state, transcript, "yielded", {});
  }
  if (!loopResult.ok) {
    const cause = causeOf(state);
    return settle(input, hooks, state, transcript, "failed", { reason: loopResult.output || "the run stopped", ...(cause !== undefined ? { cause } : {}) });
  }
  return settle(input, hooks, state, transcript, "finished", { output: loopResult.output });
}
