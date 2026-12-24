/**
 * Every path out of a run: save the state, write the outcome row, emit the closing
 * event and return the outcome.
 */

import { RUN_CANCELLED_REASON, type RunBlockerReport, type RunMessage, type RunOutcome, type RunState } from "./contract.js";
import type { PolicyHooks } from "./policy/index.js";
import { currentView, emit, policyContext, type RunAgentInput } from "./runContext.js";
import { checkpointSnapshot, newApprovalId } from "./runState.js";
import { isResumable } from "./runTurn.js";
import { buildOutcomeRow } from "./telemetry/outcomeRow.js";
import { tallyVerify } from "./telemetry/runTally.js";
import { measureWorkflow, measureWorkflowSync, workflowScope } from "./telemetry/workflowMetrics.js";
import { missingSpecEvidence, specUnverifiedReason, unverifiedSpecCheckCount } from "./policy/verify/specValidation.js";

/** The kernel retains its resumable outcome contract. Hosts expose a confirmed
 * Stop separately from a failed request, including a provider-side abort. */
export function isRunCancelled(result: RunOutcome): boolean {
  return result.kind === "failed" && result.reason === RUN_CANCELLED_REASON && result.cause === undefined;
}

/** What a terminal outcome carries beyond the state. */
interface SettleExtra {
  output?: string;
  question?: string;
  approvalId?: string;
  reason?: string;
  blocker?: RunBlockerReport;
  /** A non-transport exception that ended the run, for the surface to re-throw (a platform eviction re-arms; it is not a failure). */
  cause?: unknown;
  /** A budget or the failure breaker ended the run. */
  exhausted?: boolean;
  /** How many calls in a row failed when the breaker tripped. */
  failureStreak?: number;
}

/**
 * Save the state, write the outcome row, emit the closing event and return the
 * outcome. Every path out of the run comes through here, so a resumed tick and a
 * continuous run record the same row.
 *
 * The row is written ONCE per run (§8.2), when the run ENDS — `finished` or `failed`.
 * A `yielded` tick and a `paused` run both resume into the same run (the next tick, the
 * person's answer), so a row there would count one run several times, and the ingest
 * keeps the FIRST row per run id: an early row would shadow the real outcome.
 */
export async function settle(
  input: RunAgentInput,
  hooks: PolicyHooks,
  state: RunState,
  transcript: RunMessage[],
  kind: RunOutcome["kind"],
  extra: SettleExtra,
): Promise<RunOutcome> {
  // A transport can reject while Stop is interrupting the call. Normalize before
  // writing the outcome row and closing the trace. Preserve resumable exceptions.
  if (kind === "failed" && input.signal?.aborted && extra.cause === undefined && !extra.blocker) {
    extra = { ...extra, reason: RUN_CANCELLED_REASON };
  }
  return measureWorkflow(input.ports.events, workflowScope(input, state.step), 'settle', () => settleCore(input, hooks, state, transcript, kind, extra), (result) => result.kind === 'failed' ? isRunCancelled(result) ? 'cancelled' : 'failed' : result.kind === 'paused' ? 'blocked' : 'completed');
}

async function settleCore(input: RunAgentInput, hooks: PolicyHooks, state: RunState, transcript: RunMessage[], kind: RunOutcome['kind'], extra: SettleExtra): Promise<RunOutcome> {
  state.messages = transcript;
  const validation = state.specValidation;
  const checks = validation?.completed ?? [];
  const failedChecks = checks.filter((check) => check.exitCode !== 0).length;
  // Forced closing turns can bypass the interactive finish gate. They must still report outstanding assigned work.
  const unfinished = kind === "finished"
    ? hooks.finish.unfinishedWork(state)
      ?? (missingSpecEvidence(state) ? specUnverifiedReason(state) : null)
      ?? (failedChecks ? `PRD validation recorded ${failedChecks} failing acceptance check(s). See the run trace for their exit results.` : null)
    : null;
  if (unfinished) {
    kind = "failed";
    extra = { ...extra, reason: unfinished };
  }

  // An exception the surface will re-throw (a platform eviction) is not the run's end: the run resumes, so nothing terminal is written.
  let cause = extra.cause;
  // The run-end write-back happens on every TERMINAL outcome - finished, failed, cancelled
  // - because what a run read and changed is worth keeping whatever became of it. What a
  // run LEARNED is a judgement of a completed one, so that half is finished-only. A run that
  // parked or yielded is not over.
  if ((kind === "finished" || kind === "failed") && cause === undefined) {
    try {
      const consolidated = await measureWorkflow(input.ports.events, { ...workflowScope(input, state.step), operation: 'memory_consolidate' }, 'settle', () => hooks.memory.consolidate(
        policyContext(input, state, currentView(transcript, []), state.step, 0),
        { learn: kind === "finished" },
      ));
      if (consolidated !== undefined && input.ports.store.commitMemory) await measureWorkflow(input.ports.events, { ...workflowScope(input, state.step), operation: 'memory_commit' }, 'settle', () => input.ports.store.commitMemory!(consolidated));
    } catch (err) {
      // A failed consolidation or write-back is recorded by its absence: it must neither fail the run nor cost it the
      // state, the outcome row and the closing event below - UNLESS the surface says the exception is a resumable
      // interruption: then the run resumes, exactly as for any other port.
      if (isResumable(input, err)) cause = err;
    }
  }
  const resumable = cause !== undefined;
  if ((kind === "finished" || kind === "failed") && !resumable && extra.reason !== RUN_CANCELLED_REASON && state.telemetry) {
    const recorded = hooks.verify.recorded?.(policyContext(input, state, currentView(transcript, []), state.step, 0));
    if (recorded !== undefined) tallyVerify(state.telemetry, recorded);
  }

  // A yielded checkpoint is saved as its own snapshot: the live state continues into the next tick of this invocation.
  // A terminal save is the run's last word, so it is the live object itself.
  const saved = kind === "yielded" ? checkpointSnapshot(state) : state;
  try {
    await measureWorkflow(input.ports.events, { ...workflowScope(input, state.step), operation: 'store_save' }, 'settle', () => input.ports.store.save(saved));
  } catch (err) {
    // A store that cannot save still returns the state to the caller, who holds it, and the failure is on the run's trace.
    await emit(input.ports.events, { kind: "run.store_save_failed", step: state.step, outcome: kind, reason: err instanceof Error ? err.message : String(err) });
  }

  // A yielded tick has not finished: the next tick resumes and the trace is one run. Nor has a run that ended in an
  // exception the surface re-throws (a platform eviction): it resumes. Neither writes a row or closes the trace.
  if (kind === "yielded" || resumable) {
    return kind === "failed" || cause !== undefined ? { kind: "failed", reason: extra.reason ?? (cause instanceof Error ? cause.message : "failed"), state, cause } : { kind: "yielded", state };
  }

  // The uniform §8.2 outcome row, built from the run state the whole run carried (its tally is in `state.telemetry`).
  if (kind === "finished" || kind === "failed") {
    if (validation) {
      await emit(input.ports.events, {
        kind: "run.spec_validation", step: state.step, completed: checks.length,
        failed: failedChecks, pending: Object.keys(validation.pending ?? {}).length,
        unverified: unverifiedSpecCheckCount(state),
        incomplete: missingSpecEvidence(state),
      });
    }
    const row = measureWorkflowSync(input.ports.events, workflowScope(input, state.step), 'grade', () => buildOutcomeRow({ entryPoint: input.policy.entryPoint, runId: input.task.runId, parentRunId: input.task.dispatch.parentRunId, kind, ...(extra.reason !== undefined ? { reason: extra.reason } : {}), state }), (row) => ({ ...(row.work ?? { assigned: 0, done: 0, blocked: 0, inReview: 0, open: 0 }) }));
    try {
      if (input.ports.events.outcome) await measureWorkflow(input.ports.events, workflowScope(input, state.step), 'outcome', () => input.ports.events.outcome!(row));
    } catch {
      // As with the trace: a broken sink records nothing.
    }
    // Only a TERMINAL settle closes the trace. A paused run resumes into the same run (the person's answer), so a
    // `run.finished(paused)` here would be followed by a second `run.finished` when it ends.
    if (extra.blocker) await emit(input.ports.events, { kind: "run.blocked", step: state.step, report: extra.blocker });
    await emit(input.ports.events, { kind: "run.finished", step: state.step, outcome: kind });
  }

  if (kind === "finished") return { kind, output: extra.output ?? "", state };
  if (kind === "paused") return { kind, question: extra.question ?? "", approvalId: extra.approvalId ?? newApprovalId(state), state };
  return { kind, reason: extra.reason ?? "failed", state, ...(extra.cause !== undefined ? { cause: extra.cause } : {}), ...(extra.exhausted ? { exhausted: true } : {}), ...(extra.failureStreak !== undefined ? { failureStreak: extra.failureStreak } : {}), ...(extra.blocker ? { blocker: extra.blocker } : {}) };
}

