/**
 * The kernel's hooks: WHEN each policy hook runs inside one turn. Split out of
 * `runAgent.ts` so the driver holds only setup, the loop call and the outcome (PRD 35 §5
 * rule 4). Every decision here belongs to a policy module; this file only orders the
 * calls and applies what they return to the transcript and the trace. It never branches
 * on `RunPolicy.entryPoint`.
 */

import { verifiedEditReply } from "./policy/finish/verifiedEdit.js";
import { measureWorkflow, workflowScope } from "./telemetry/workflowMetrics.js";
import { nextRetry } from "./runRetry.js";
import type { LoopDispatchResult, LoopHooks } from "@builderforce/agent-loop";

import { RUN_CANCELLED_REASON, type ContextPack, type ModelUsage, type RunMessage, type RunState } from "./contract.js";
import { budgetAfterTurn, budgetBeforeTurn, budgetPrecheck } from "./kernelBudget.js";
import { prepareTurn } from "./kernelStep.js";
import { finalSource, isMutationCall, optionsOf, rewriteRow } from "./kernelHelpers.js";
import type { PolicyContext, PolicyHooks } from "./policy/index.js";
import { steerSkip, type InterruptWatch } from "./policy/steering/index.js";
import { steeringTakers } from "./kernelSteering.js";
import { noToolCallsHook, truncatedReplyContinues } from "./kernelNoTools.js";
import { appendRows, currentView, emit, policyContext, toPolicyCall, type RunAgentInput, type TurnFacts } from "./runContext.js";
import { rememberChange } from "./runState.js";
import { callKinds, observedToolData, ownsCall, type TurnSelection } from "./runTurn.js";
import { nativeOfTurn } from "./runRows.js";
import type { UsdBudget } from "./policy/budget/usd.js";
import type { CacheServedStreak } from "./policy/tools/cacheServedStreak.js";
import { LINKED_WORK_OPEN, lastFinishReason } from "./policy/finish/index.js";
import { blocksChildSpawn } from "./policy/subagents/child.js";
import { settleRequested, toolCallHooks } from "./kernelToolHooks.js";
import { observeSpecCheck, specValidationRetry } from "./policy/verify/specValidation.js";
import { bumpMutations, tallyCall, tallyTurn, tallyVerify, type RunTally } from "./telemetry/runTally.js";
import { isReadOnlyShellCall, isWorkingTreeWriteTool, resolveToolAlias, type ToolSchema } from "@builderforce/agent-tools";
import type { TurnInterruption } from "./surface.js";
import type { RunBlockerReport } from "./policy/guards/forced/blocker.js";

/** What the kernel hooks share with the driver across one invocation. */
export interface KernelRun {
  input: RunAgentInput;
  state: RunState;
  hooks: PolicyHooks;
  transcript: RunMessage[];
  offered: ToolSchema[];
  /** The context pack the run carries (rendered into every request's volatile tail). */
  pack: ContextPack;
  tally: RunTally;
  /** Where an interrupting steer is watched (the steering port). */
  watch: InterruptWatch;
  /** Whether the loop will run another step after the one at `at` (its step cap and per-call cap leave room), so a recovery that needs a next turn is only asked for when one exists. */
  hasStepAfter(at: { step: number; stepInCall: number }): boolean;
  /** The current turn's text, for the guards' turn fold (A3's readiness claims). */
  turnContent: string;
  /** The current turn's native blocks and fields, put back on any row that restates what the model said. */
  turnNative?: Pick<RunMessage, "parts" | "meta">;
  /** A steered stop command arrived: the run settles cancelled, no further model turn. */
  stopped: boolean;
  /** How the turn that just ended was served, for the hooks and dispatch that follow it. */
  facts: TurnFacts;
  /** The tools policy's selection for THIS step, made once in `beforeTurn` and reused by the request. */
  selection?: TurnSelection;
  /** A blocker accepted instead of a change on this invocation's forced turn. */
  blocker?: RunBlockerReport;
  /** The calls in a row the read cache answered (the no-progress breaker's count). */
  cache: CacheServedStreak;
  /** The run's hold on its USD cap (`RunPolicy.budgets.usd`); absent when the run has none. */
  budget?: UsdBudget;
  /** A turn was begun (`turn.started`) and its answer has not come back: the model request is out, so an abort leaves it possibly billed. */
  turnOpen: boolean;
  /** The calls the surface was told were `requested` this step and has not yet had `settled` (`kernelToolHooks.ts`). */
  requested?: Array<{ id: string; name: string }>;
}

/** The kernel hooks for one invocation of the run. */
export function kernelHooks(run: KernelRun): LoopHooks<RunMessage> {
  const { input, state, hooks, transcript, offered, tally } = run;
  const { ports, policy } = input;

  const contextAt = (step: number, turn: number): PolicyContext => policyContext(input, state, currentView(transcript, offered), step, turn);
  const append = (...rows: RunMessage[]): void => appendRows(input, transcript, ...rows);

  /** The verify a finish waits on (`RunPolicy.verify`): a failing verdict refuses it. */
  const verifyBlock = async (pctx: PolicyContext): Promise<string | null> => {
    const validation = specValidationRetry(state);
    if (validation) return validation;
    if (policy.verify === "none") return null;
    const verdict = await hooks.verify.verify(pctx);
    if (verdict && verdict.ran !== false) tallyVerify(tally, verdict.ok);
    return verdict && !verdict.ok ? verdict.note ?? "Verification failed: fix it before finishing." : null;
  };

  // The results a covered read was answered with: no tool ran, so none of them is a
  // served read, a write, a counted call or a fact for memory — only a stub the model reads.
  const stubs = new WeakSet<LoopDispatchResult>();
  // The results of a call the run PARKED on a person (a governance gate): the call never ran, so it is no counted
  // call and no error; the retry after the answer is the call that counts.
  const held = new WeakSet<LoopDispatchResult>();
  /** When each call started, so a call's duration is MEASURED, not inferred from the events around it. */
  const starts = new Map<string, number>();

  const { takeSteers, takeJoined, lateSteerNote, takeFollowUps, flushFinishDirections } = steeringTakers(run, contextAt);

  return {
    beforeTurn: async (ctx) => {
      run.turnOpen = false;
      // A step that ended some way no hook saw (a Stop mid-batch) leaves nothing claimed into this one.
      await settleRequested(run, ctx.step);
      // Steering is drained BEFORE the model is asked, so a message typed mid-run reaches
      // the next call rather than the one after it.
      const steering = await takeSteers(ctx);
      if (steering === "stop") return { action: "stop", ok: false, output: RUN_CANCELLED_REASON, finished: true };
      const summary = state.verifiedReply;
      delete state.verifiedReply;
      if (summary && steering === "none" && !input.signal?.aborted) {
        const pctx = contextAt(ctx.step, ctx.stepInCall);
        pctx.content = summary;
        const accepted = await measureWorkflow(ports.events, { ...workflowScope(input, ctx.step), operation: "close_out" }, "finish", async () => {
          if (await hooks.finish.liveChildren?.(pctx) || hooks.finish.settleBlock(pctx) || hooks.subagents.backstop(pctx)) return false;
          if (await verifyBlock(pctx) || await hooks.finish.gate(pctx)) return false;
          if (await hooks.guards.finish?.(pctx, { block: null })) return false;
          if (await takeFollowUps(ctx) || await takeSteers(ctx) !== "none") return false;
          return !input.signal?.aborted && !run.watch.hasInterrupt();
        }, ok => ok ? "completed" : "blocked", input.signal, ok => ({ modelTurnsAvoided: Number(ok) }));
        if (run.stopped || input.signal?.aborted) return { action: "stop", ok: false, output: RUN_CANCELLED_REASON, finished: true };
        if (accepted) {
          append({ role: "assistant", content: summary });
          return { action: "stop", ok: true, output: summary, finished: true };
        }
      }
      // A run that is already over its cap, or whose shared ledger is stopped, is contained BEFORE the step does any work that costs
      // (tool selection, compaction - which can call the summarizer - the memory brief); the sized hold is placed after them.
      const stopped = await budgetPrecheck(run, ctx);
      if (stopped) return stopped;

      // Compaction charges the schemas the model will be SHOWN, not every tool the surface
      // could run: a board with hundreds of tools advertises a fixed, ranked set.
      const base = currentView(transcript, offered);
      const selectNow = async (): Promise<readonly ToolSchema[] | void> => hooks.tools.select(policyContext(input, state, base, ctx.step, ctx.stepInCall), offered);
      // The guards' forced-turn ladder (a surface that binds it) decides first, BEFORE the tools are selected: the plan budget's
      // hand-off turn moves the policy to the coding role, which the selection then reads. A provider failure the model policy
      // re-asks takes the SAME forced turn again: a retry never spends what the ladder had decided.
      const retry = state.retryForced ?? (run.selection?.retried ? run.selection.forced : undefined);
      delete state.retryForced;
      const forced = retry ?? await hooks.guards.forcedTurn?.(policyContext(input, state, base, ctx.step, ctx.stepInCall), { select: async () => (await selectNow()) ?? offered, cache: run.cache });
      // The surface may shape the turn (force it, add to the menu); it is asked once per step, and the policy's selection is its input.
      const surfaceMenu = await ports.platform?.turn?.({
        step: ctx.step,
        select: async () => (forced ? forced.selected : (await selectNow()) ?? offered),
        progress: { rungs: state.stall?.rungs ?? {} },
        cache: run.cache,
        ...(forced?.menu ? { forced: forced.menu } : {}),
      });
      const menu = surfaceMenu ?? forced?.menu;
      // A3's `finish` (the guards' `finalTurn`): the run's change is made and verified, so this turn offers NO tools — the model writes
      // its final report and the run ends. An empty menu is a decision the turn honours, and a forced tool choice cannot apply to it.
      // A turn the SURFACE already forced (its own required call) wins this step: the finish is not dropped — it stays pending in the
      // guards' state and takes the next step. It is only spent in `afterTurn`, once the final turn was actually answered, so a run
      // evicted between the snapshot and the answer still owes it.
      // The SURFACE may mark its own menu final (`TurnMenu.final`: a finishing run's last, empty menu): it is judged as A3's final turn
      // is: it advertises no tools (the turn is judged against that empty menu) and takes no tool choice. It spends nothing of the
      // guards' pending finish.
      const carriedFinal = run.facts.finalContinue;
      run.facts.finalContinue = undefined;
      const finalBy = finalSource(menu, () => hooks.guards.finalTurn?.(policyContext(input, state, base, ctx.step, ctx.stepInCall)) === true, forced?.menu) ?? carriedFinal;
      const finalTurn = finalBy !== undefined;
      const advertised = finalTurn ? [] : (menu?.tools ?? forced?.selected ?? (await selectNow()))
        ?.filter((schema) => !blocksChildSpawn(input.task.dispatch, schema.function.name));
      const selection: TurnSelection = {
        tools: advertised,
        ...(forced ? { forced } : {}),
        ...(menu?.toolChoice && !finalTurn ? { toolChoice: menu.toolChoice } : {}),
        ...(menu?.tail && menu.tail.length > 0 ? { tail: menu.tail } : {}),
        ...(finalBy ? { final: true as const, finalBy } : {}),
      };
      run.selection = selection;
      await prepareTurn(run, selection, advertised, ctx);
      // The run's USD cap and the shared ledger hold the turn, at its real size: the selection, the compacted transcript and the tail
      // are all known now. A contained run stops before the turn is announced (`kernelBudget.ts`).
      const contained = await budgetBeforeTurn(run, ctx);
      if (contained) return contained;

      // What the previous step's completion said about itself ends with that step: a step that
      // yields nothing (`{ skip: true }`, a provider re-route) must not leave it for the next.
      run.facts.model = undefined;
      run.facts.interruption = undefined;

      await emit(ports.events, { kind: "turn.started", step: ctx.step });
      run.turnOpen = true;
      return undefined;
    },

    afterTurn: async (ctx, turn) => {
      run.turnOpen = false;
      run.turnContent = turn.content ?? "";
      run.turnNative = nativeOfTurn(turn.meta);
      const meta = turn.meta && typeof turn.meta === "object" ? (turn.meta as { model?: string; usage?: ModelUsage; interrupted?: TurnInterruption; finishReason?: string }) : undefined;
      const model = meta ? meta.model : tally.model;
      const usage = meta?.usage;
      run.facts.model = meta?.model;
      run.facts.interruption = meta?.interrupted;
      // The ONE `run.retry` step (PRD 51): a cut-off or unparseable turn is recovered here and on the ladder for EVERY surface, so it is named
      // once, here, never per surface (`runRetry.ts`).
      const retry = nextRetry(run.facts, meta?.interrupted, run.selection?.final === true);
      if (retry) await emit(ports.events, { kind: "run.retry", step: ctx.step, ...retry, finishReason: meta?.finishReason ?? null, model: model ?? null });
      // A3's final turn was answered: the finish it owed is spent (see `beforeTurn`). A surface-final turn owes the guards nothing.
      // A final turn the output limit cut short is continued (`kernelNoTools.ts`): its finish stays due, so the continuation is final too
      // and never hands the tools back (the due flag is in the guards' snapshot, so a stepped run resumes on it).
      if (run.selection?.finalBy === "guards" && !truncatedReplyContinues(run, ctx)) hooks.guards.finalTurnDone?.(contextAt(ctx.step, ctx.stepInCall));
      tallyTurn(tally, model, usage);
      await budgetAfterTurn(run, ctx.step, usage, model);
      await emit(ports.events, { kind: "model.completed", step: ctx.step, ...(model ? { model } : {}), ...(usage ? { usage } : {}) });
    },

    onNoToolCalls: noToolCallsHook(run, { contextAt, append, takeSteers, takeJoined, takeFollowUps, verifyBlock }),

    onRepetitionLoop: async (ctx, loop) => {
      await emit(ports.events, { kind: "loop.repetition", step: ctx.step, copies: loop.copies, block: loop.block });
    },

    // The tool-call hooks (`kernelToolHooks.ts`): the model's calls arrive, and each is decided before it dispatches.
    ...toolCallHooks(run, { contextAt, takers: { takeSteers, takeFollowUps }, starts, stubs, held }),

    onFinish: async (ctx, summary, call) => {
      const pctx = contextAt(ctx.step, ctx.stepInCall);
      pctx.content = summary;
      pctx.toolCalls = [toPolicyCall(call)];
      // The verify runs first: a finish the declared checks refuse never reaches the gates.
      const verifyRefused = await verifyBlock(pctx);
      const gated = verifyRefused ?? (await hooks.finish.gate(pctx));
      // D1: the cascade learns the NAMED verdict of this finish attempt (a red CI is the model's failure, CI still running is not).
      // A refusal by the verify phase is not a finish gate's: it carries no gate reason.
      const reason = verifyRefused ? "verify" : lastFinishReason(state);
      const judged = hooks.guards.finish ? await hooks.guards.finish(pctx, { block: gated, reason }) : gated;
      const block = judged ?? hooks.subagents.backstop(pctx);
      if (block) {
        // An open-work hold is not a gate the finish failed: it must not spend the one-shot honesty gate (`finishBlockedOnce`).
        const openWorkHold = gated != null && block === gated && reason === LINKED_WORK_OPEN;
        if (!openWorkHold) state.finish = { ...state.finish, finishBlockedOnce: true };
        return block;
      }
      // A message steered in while this finish was in flight is never lost (§6.3): the call
      // is answered with it instead, so the run takes one more turn for it. (The steer is NOT
      // spliced into the transcript here — the finish call's own result row must follow the
      // assistant row that made it.)
      return lateSteerNote(ctx);
    },

    onAskHuman: async (ctx, control) => {
      // The approver's channel already answered 'paused': the run parks on that record. Asking
      // again could answer in-run and report a call that never ran as done.
      if ((control as { parked?: true }).parked) return undefined;
      const answer = await hooks.ask.answer(contextAt(ctx.step, ctx.stepInCall), control.question, optionsOf(control));
      // Answered in-run: the kernel puts the answer in the call's own row and does not park
      // the run. Anything else returns nothing, and the run pauses on the person.
      if (answer.kind === "answered") return { data: { ok: true, answer: answer.answer } };
      return undefined;
    },

    afterDispatch: async (call, result, message, ctx) => {
      delete state.verifiedReply;
      const stub = stubs.has(result) || held.has(result);
      // What the call was, for the no-progress count: a surface's cached or conversational answer is not a run of the host.
      const kind = callKinds.get(result);
      if (!stub) {
        if (kind === "cached") run.cache.served(ctx.step);
        else if (kind !== "neutral") run.cache.ran();
      }
      const ok = !result.isError && !(result.data && typeof result.data === "object" && (result.data as { ok?: unknown }).ok === false);
      if (!stub) {
        // The trace and the tally take the same verdict, so the outcome row and the
        // event trace never disagree.
        tallyCall(tally, ctx.step, call.name, call.args, result.data, ok);
        // The mutation count is the shell result cache's key (a cached result is valid only
        // while the count is unchanged): feed it from the SAME verdict and call the read
        // classifier trusts, so a cache entry never outlives the mutation that moves the key.
        if (ok && isMutationCall(call.name, call.args)) bumpMutations(tally);
        const canonical = resolveToolAlias(call.name);
        if (ok && (isWorkingTreeWriteTool(canonical)
          || (canonical === "run_command" && !isReadOnlyShellCall(canonical, call.args)))) {
          // Replaced, never written in place (a saved checkpoint holds its own copy, `checkpointSnapshot`; replacing keeps that true for any reader).
          state.finish = { ...state.finish, ciVerified: false };
          delete tally.verify;
        }
        // `ctx.step` is the kernel's live step; `state.step` lags until the loop returns.
        await emit(ports.events, { kind: "tool.dispatched", step: ctx.step, tool: call.name, ok, callId: call.id, args: call.args, result: result.data }, { durationMs: Date.now() - (starts.get(call.id) ?? Date.now()) });
        starts.delete(call.id);
      }
      const pctx = contextAt(ctx.step, ctx.stepInCall);
      const pcall = toPolicyCall(call);
      // What the model reads on this call: D7's post-edit note, then the early delegation
      // nudge on the read that earned it. Applied to the row the kernel already pushed.
      let data = result.data;
      const noted = await hooks.guards.observe(pctx, pcall, data, result.isError === true);
      if (noted) data = noted.data;
      const nudged = hooks.subagents.nudge(pctx, pcall, data);
      if (nudged) data = nudged.data;
      if (data !== result.data) rewriteRow(message, data, message.parts !== undefined || ports.platform?.verbatimText === true);
      if (!stub) {
        hooks.tools.observe?.(pctx, pcall, data, result.isError === true);
        if (!kind) {
          hooks.verify.observe?.(pctx, pcall, result.data, message.meta, ok);
          if (state.specValidation) observeSpecCheck(state, { ...pcall, name: resolveToolAlias(pcall.name) }, observedToolData.get(result), message.meta?.details, ok);
        }
        // The run's memory is the WORKSPACE's (files read and written, searches made); a
        // call on the surface's own tools acted on its board, not on this work.
        if (!ownsCall(ports, call.name)) await hooks.memory.observe?.(pctx, pcall, result.data, result.isError);
        rememberChange(state, call, ok, result.data);
        if (!kind && ok && call.name === "run_command") {
          state.verifiedReply = verifiedEditReply(pctx, pcall, result.data, message.meta?.details);
        }
      }
      // A call the run parked on an approver ends the turn's dispatching: nothing after it may run while the run waits on a
      // person (the retry after the answer re-asks for them).
      if (held.has(result) && (result.control as { parked?: true } | undefined)?.parked) {
        return { skipRemaining: { data: { ok: false, skipped: true, error: "Not run: the run is parked on an approval." }, isError: false } };
      }
      // An interrupting steer skips the rest of this turn's calls (§6.3).
      return steerSkip(run.watch);
    },

    afterToolCalls: async (ctx) => {
      // Every call of the step is over (ran, or was skipped): what the surface claimed at `requested` and no call took is settled.
      await settleRequested(run, ctx.step);
      await flushFinishDirections(ctx.step);
      // The guards fold the turn: D1's cascade and A3's trips, readiness claims included.
      // A turn that acted was not a stall, so the re-prompt budget starts full again.
      const pctx = contextAt(ctx.step, ctx.stepInCall);
      await hooks.guards.endTurn?.(pctx, run.turnContent);
      hooks.stall.acted?.(pctx);
      await ports.platform?.turnEnded?.({ step: ctx.step });
      // A round in which a call was declined says, ONCE, how to stop it recurring — after
      // the complete calls ran and the declined one got its own result.
      if (run.facts.refused) {
        run.facts.refused = false;
        const directive = ports.platform?.malformed?.roundDirective(run.facts.interruption === "truncated");
        if (directive) append({ role: "system", content: directive });
      }
      await emit(ports.events, { kind: "turn.finished", step: ctx.step });
      return undefined;
    },
  };
}

