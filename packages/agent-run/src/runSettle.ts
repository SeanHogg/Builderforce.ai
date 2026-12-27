/**
 * Every path out of a run: save the state, write the outcome row, emit the closing
 * event and return the outcome.
 */

import { RUN_CANCELLED_REASON, type RunBlockerReport, type RunMessage, type RunOutcome, type RunState, type RunStore } from "./contract.js";
import type { PolicyHooks } from "./policy/index.js";
import { currentView, emit, policyContext, type RunAgentInput } from "./runContext.js";
import { checkpointSnapshot, newApprovalId } from "./runState.js";
import { isResumable } from "./runTurn.js";
import { buildOutcomeRow } from "./telemetry/outcomeRow.js";
import { tallyVerify } from "./telemetry/runTally.js";
import { failedEfficiencyRules, runEvidenceOf, type RunTraceEvidence } from "./telemetry/runTrace.js";
import { closeSettle, decideSettle, openSettle } from "./telemetry/spanCollector.js";
import { measureWorkflow, measureWorkflowSync, workflowScope } from "./telemetry/workflowMetrics.js";
import { improvementBlock } from "./policy/verify/improvement.js";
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
  // The settle's own spans wait until it knows whether it ends the run (`decideSettle` below); its stage span closes inside.
  openSettle(state);
  try {
    return await measureWorkflow(input.ports.events, workflowScope(input, state.step), 'settle', () => settleCore(input, hooks, state, transcript, kind, extra), (result) => result.kind === 'failed' ? isRunCancelled(result) ? 'cancelled' : 'failed' : result.kind === 'paused' ? 'blocked' : 'completed', undefined, () => settleCounters(input.ports.store));
  } finally {
    closeSettle(state);
  }
}

async function settleCore(input: RunAgentInput, hooks: PolicyHooks, state: RunState, transcript: RunMessage[], kind: RunOutcome['kind'], extra: SettleExtra): Promise<RunOutcome> {
  state.messages = transcript;
  const validation = state.specValidation;
  const checks = validation?.completed ?? [];
  const failedChecks = checks.filter((check) => check.exitCode !== 0).length;
  // Forced closing turns can bypass the interactive finish gate. They must still report outstanding assigned work.
  const unfinished = kind === "finished"
    ? hooks.finish.unfinishedWork(state)
      ?? improvementBlock(state)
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

  // Only a terminal settle's spans are the run's trace: a yield, a pause or a resumable exception resumes into the same run,
  // and its settle is never collected, so the trace is the same on every host (`spanCollector`).
  const terminal = (kind === "finished" || kind === "failed") && !resumable;
  decideSettle(state, terminal);
  if (savesAt(input.ports.store, terminal)) await saveCheckpoint(input, state, kind);

  // A yielded tick has not finished: the next tick resumes and the trace is one run. Nor has a run that ended in an
  // exception the surface re-throws (a platform eviction): it resumes. Neither writes a row or closes the trace.
  if (kind === "yielded" || resumable) {
    return kind === "failed" || cause !== undefined ? { kind: "failed", reason: extra.reason ?? (cause instanceof Error ? cause.message : "failed"), state, cause } : { kind: "yielded", state };
  }

  // The uniform §8.2 outcome row, built from the run state the whole run carried (its tally is in `state.telemetry`).
  let settled: RunTraceEvidence | undefined;
  if (kind === "finished" || kind === "failed") {
    if (validation) {
      await emit(input.ports.events, {
        kind: "run.spec_validation", step: state.step, completed: checks.length,
        failed: failedChecks, pending: Object.keys(validation.pending ?? {}).length,
        unverified: unverifiedSpecCheckCount(state),
        incomplete: missingSpecEvidence(state),
      });
    }
    const graded = measureWorkflowSync(input.ports.events, workflowScope(input, state.step), 'grade', () => buildOutcomeRow({ entryPoint: input.policy.entryPoint, runId: input.task.runId, parentRunId: input.task.dispatch.parentRunId, kind, ...(extra.reason !== undefined ? { reason: extra.reason } : {}), state }), (row) => ({ ...(row.work ?? { assigned: 0, done: 0, blocked: 0, inReview: 0, open: 0 }) }));
    // The run's own spans and the efficiency rules over them ride on the ONE outcome row (absent when the host measured no spans).
    // `efficiency` IS run-delta's report: the event reads the report the settle holds, never the wire shape back.
    // Computed ONCE, here: the row, the event and the returned outcome all carry this same object (a host delivers it as it is).
    const evidence = runEvidenceOf(state);
    settled = evidence;
    const row = evidence ? { ...graded, ...evidence } : graded;
    const failedRules = evidence ? failedEfficiencyRules(evidence.efficiency) : [];
    if (failedRules.length > 0) await emit(input.ports.events, { kind: "run.efficiency_findings", step: state.step, findings: failedRules });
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

  const carried = settled ? { evidence: settled } : {};
  if (kind === "finished") return { kind, output: extra.output ?? "", state, ...carried };
  if (kind === "paused") return { kind, question: extra.question ?? "", approvalId: extra.approvalId ?? newApprovalId(state), state };
  return { kind, reason: extra.reason ?? "failed", state, ...carried, ...(extra.cause !== undefined ? { cause: extra.cause } : {}), ...(extra.exhausted ? { exhausted: true } : {}), ...(extra.failureStreak !== undefined ? { failureStreak: extra.failureStreak } : {}), ...(extra.blocker ? { blocker: extra.blocker } : {}) };
}

/**
 * Whether this settle hands the store a checkpoint. A durable store gets one at every settle, so a later tick, a parked approval
 * or a re-armed eviction resumes from it. A store that keeps nothing (`durable: false`) gets one only at the TERMINAL settle. A
 * yield, a pause or a resumable exception returns the live state in the outcome, and the host holds the state from there. A copy
 * nobody reads is not taken, and no save span is recorded for it: a save that did not happen is not measured as a 0 ms one.
 */
export function savesAt(store: Pick<RunStore, "durable">, terminal: boolean): boolean {
  return terminal || store.durable !== false;
}

/**
 * The settle span's own fact: whether the run's store is durable (`durable: 1`) and so was handed this settle's checkpoint whatever
 * the settle's kind. A reader of the spans (the bench's `missingDurableSaves`) can then tell a store that keeps nothing, whose
 * yielded settles have no `store_save` by design, from a durable one that lost a save.
 */
export function settleCounters(store: Pick<RunStore, "durable">): { durable: 0 | 1 } {
  return { durable: store.durable === false ? 0 : 1 };
}

/**
 * EVERY save hands the store its own snapshot, never the live object: the live state goes on after a yield or a pause (more
 * spans, the next tick), and even after a terminal save the host still appends its own spans and work evidence to it.
 */
async function saveCheckpoint(input: RunAgentInput, state: RunState, kind: RunOutcome["kind"]): Promise<void> {
  const saved = checkpointSnapshot(state);
  try {
    await measureWorkflow(input.ports.events, { ...workflowScope(input, state.step), operation: 'store_save' }, 'settle', () => input.ports.store.save(saved));
  } catch (err) {
    // A store that cannot save still returns the state to the caller, who holds it, and the failure is on the run's trace.
    await emit(input.ports.events, { kind: "run.store_save_failed", step: state.step, outcome: kind, reason: err instanceof Error ? err.message : String(err) });
  }
}

