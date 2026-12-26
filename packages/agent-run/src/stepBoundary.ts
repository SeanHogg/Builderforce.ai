/**
 * The boundary between two steps of a run: what a step leaves on the state, and what the next one starts without. The ONE place both
 * are written. A run whose store keeps checkpoints crosses it by leaving the kernel (`runTick`, one step each); a run whose store
 * keeps nothing crosses it inside one kernel loop (the `betweenSteps` hook, `kernelHooks.ts`). Both read the same state after it, so
 * the next request, and everything the run decides, is the same either way.
 */
import type { TurnContext } from "@builderforce/agent-loop";
import type { RunMessage } from "./contract.js";
import type { KernelRun } from "./kernelHooks.js";
import { forgetCause, offeredSchemas } from "./runTurn.js";

/** What a step's entry drops: a resumable cause an earlier step recorded, and whatever the run's opener keeps per step. */
export function enterStep(entered: Pick<KernelRun, "state" | "stepBegan">): void {
  forgetCause(entered.state);
  entered.stepBegan?.();
}

/** A hold no turn settled goes back to the shared ledger, or is charged as an estimate when an abort cut off the request it was held for. */
export function settleHold(run: KernelRun): void {
  if (run.input.signal?.aborted && run.turnOpen) run.budget?.forfeit();
  else run.budget?.release();
  run.turnOpen = false;
}

/** A step is over: its hold is settled, and what it carries to the next one is on the state. `step` is the next step's index. */
export function endStep(run: KernelRun, step: number, failureStreak: number): void {
  const { state } = run;
  settleHold(run);
  state.step = step;
  if (run.selection?.retried && run.selection.forced) state.retryForced = run.selection.forced;
  else delete state.retryForced;
  const { retries, finalTruncations, finalContinue } = run.facts;
  if (retries || finalTruncations || finalContinue) state.continuation = { retries, finalTruncations, finalContinue };
  else delete state.continuation;
  if (failureStreak) state.failureStreak = failureStreak;
  else delete state.failureStreak;
  state.reads = { ...state.reads, servedStreak: run.cache.state() };
}

/** What a step starts from: the facts the state carries, and nothing the step before said, selected or was served. */
export function stepFacts(state: KernelRun["state"]): Pick<KernelRun, "turnContent" | "facts" | "turnNative" | "selection"> {
  return { turnContent: "", facts: { ...state.continuation, refused: false }, turnNative: undefined, selection: undefined };
}

/** The tools the run can dispatch at its current step. Asked every step: a surface may withdraw some as the run goes (`PlatformTools.schemas`). */
export function offeredNow({ input, state }: Pick<KernelRun, "input" | "state">): KernelRun["offered"] {
  return offeredSchemas(input.ports, { rungs: state.stall?.rungs ?? {} }, input.task.dispatch);
}

/**
 * Cross the boundary inside one kernel loop. A stopped run enters no further step, so it settles on what the step that ended left.
 * The kernel's output starts empty again: only what the LAST step says is the run's answer, never an earlier step's narration.
 */
export function crossStep(run: KernelRun, ctx: TurnContext<RunMessage>): { output: string } {
  endStep(run, ctx.step, ctx.failureStreak);
  if (!run.input.signal?.aborted) {
    enterStep(run);
    Object.assign(run, stepFacts(run.state));
    run.offered = offeredNow(run);
  }
  return { output: "" };
}
