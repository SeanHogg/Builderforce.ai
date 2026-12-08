import { reportCaughtError } from '../observability/caughtErrorReporter';
/**
 * Stale-execution reaper.
 *
 * Executions are driven to a terminal state by the agent that runs them
 * (self-hosted host or the cloud background loop). If that agent's host crashes,
 * its WebSocket drops mid-run, or a queued cloud run is lost, the `executions`
 * row is stranded in `running` / `submitted` / `pending` forever — there was no
 * heartbeat or timeout to fail it. That stuck status pollutes the dashboard, the
 * fleet "active runs" view, and success-rate math.
 *
 * This sweep (run as a registered operation) fails any non-terminal
 * execution that has outlived its deadline:
 *   • `running`              — startedAt older than RUNNING_DEADLINE_MS
 *   • `pending`/`submitted`  — createdAt older than QUEUED_DEADLINE_MS (never
 *                              picked up by any agent)
 *   • `paused`               — idle (updatedAt) older than PAUSED_DEADLINE_MS: a run
 *                              parked on an `ask_human` question nobody answered.
 *                              Nothing used to reap these, yet auto-run counts a
 *                              paused run as LIVE — so one unanswered question
 *                              blocked the ticket's autonomy forever.
 *
 * Idempotent and best-effort: it only touches rows past the deadline, so running
 * it every few minutes is safe.
 *
 * The deadlines live in `staleExecutionDeadlines.ts` (re-exported below), the candidate
 * pulls in `reaperCandidates.ts`, the host-failover re-dispatch in
 * `hostFailoverRedispatch.ts`, the cloud self-heal in `reaperCloudRequeue.ts` and the
 * smaller passes in `reaperBatchSteps.ts`.
 */

import { and, eq, inArray, sql } from 'drizzle-orm';
import type { Env } from '../../env';
import { buildDatabase, type Db } from '../../infrastructure/database/connection';
import { executionPauseState, executions } from '../../infrastructure/database/schema';
import { insertToolAudit } from '../audit/toolAuditWrite';
import { acrossTenants } from '../../infrastructure/database/tenantScope';
import { buildRuntimeService } from '../../buildRuntimeService';
import { runFailureEventRow } from './recordRunFailureEvent';
import type { LandedRun } from './executionLandedEffects';
import { cloudOrphanReason, cloudSilenceCeilingMs, PAUSED_ORPHAN_REASON } from './orphanReasons';
import { buildExecutionRepository } from '../../buildExecutionRepository';
import { parseExecutor } from './cloudDispatch';
import { isSelfHealEligible } from './cloudSelfHeal';
import { resolveParkAgeTimeoutMs, runParkAgeTimeoutSweep, type ParkAgeTimeoutResult } from '../maintenance/parkAgeTimeout';
import { anyStale, LIVE_RUN_MAX_AGE_MS, probeStaleWork, REAP_BATCH_LIMIT, stalePredicates } from './staleExecutionProbe';
import { signalPendingWork } from '../operations/workIndicators';
import { revokeRunPrincipalsForExecutions } from '../agentIdentity/agentRunIdentity';
import { executionsWithPendingSteers } from './lateSteerStore';
import { settleLateSteersSafely } from './lateSteerFollowUp';
import { HANDOFF_START_TIMEOUT_MS } from './handoffStartTimeout';
import {
  CLOUD_RUNNING_DEADLINE_MS,
  PAUSED_DEADLINE_MS,
  QUEUED_DEADLINE_MS,
  RUNNING_DEADLINE_MS,
} from './staleExecutionDeadlines';
import { pullCloudCandidates, pullHostCandidates } from './reaperCandidates';
import { failoverReason, redispatchHostRun } from './hostFailoverRedispatch';
import { requeueCloudRun } from './reaperCloudRequeue';
import { failStaleBatch, reapDroppedHandoffs, retryPendingSteers } from './reaperBatchSteps';
import { reapedRunOf, tsToMs, type HostCandidateRow, type ReapedRow } from './reaperRows';

export {
  CLOUD_RUNNING_DEADLINE_MS,
  PAUSED_DEADLINE_MS,
  QUEUED_DEADLINE_MS,
  RUNNING_DEADLINE_MS,
  cloudPastCeiling,
} from './staleExecutionDeadlines';

interface ReapResult {
  failedRunning: number;
  failedQueued: number;
  /** Runs parked on an unanswered `ask_human` question past PAUSED_DEADLINE_MS,
   *  failed so the ticket they were blocking can auto-run again. */
  failedPaused: number;
  /** Orphaned cloud runs re-queued ONCE on the durable executor (CloudRunnerDO)
   *  instead of being failed — self-healing for a run that died before completing. */
  requeuedCloud: number;
  /** Stranded SELF-HOSTED runs re-dispatched ONCE onto another online host in the tenant
   *  (PRD 39 §4b fleet failover), once the write-ahead rule proves nothing unsafe ran. */
  redispatchedHost: number;
  /** Tickets parked on a never-settling run_workflow that were surfaced to
   *  needs_attention by the park-age timeout (best-effort sibling sweep). */
  parkAge: ParkAgeTimeoutResult;
}

/** The fan-out a reaped (FAILED) run is owed beyond its row: the SAME one `RuntimeService.update` fires (task sync, managed callback,
 *  attribution, chat milestone, audit). Injectable so the sweep's tests assert the hand-off without a full runtime. */
export type SettleReapedFailures = (runs: ReadonlyArray<LandedRun & { errorMessage: string | null }>) => Promise<void>;

export async function reapStaleExecutions(
  env: Env,
  nowMs = Date.now(),
  db: Db = buildDatabase(env),
  settleFailures: SettleReapedFailures = async (runs) => buildRuntimeService(env, db).settleLandedFailures(runs),
): Promise<ReapResult> {
  // The ONE writer of a reaped run's terminal status (a set-based, guarded UPDATE that records the outcome rows).
  const executionRepo = buildExecutionRepository(db);
  const stale = stalePredicates({
    running: new Date(nowMs - RUNNING_DEADLINE_MS).toISOString(),
    cloudRunning: new Date(nowMs - CLOUD_RUNNING_DEADLINE_MS).toISOString(),
    queued: new Date(nowMs - QUEUED_DEADLINE_MS).toISOString(),
    handoff: new Date(nowMs - HANDOFF_START_TIMEOUT_MS).toISOString(),
    paused: new Date(nowMs - PAUSED_DEADLINE_MS).toISOString(),
    parkAge: new Date(nowMs - resolveParkAgeTimeoutMs(env)).toISOString(),
    liveRunsStartedAfter: new Date(nowMs - LIVE_RUN_MAX_AGE_MS).toISOString(),
  });

  // Idle gate: one EXISTS probe decides which sweeps below have any work, so a quiet
  // platform costs a single statement instead of every UPDATE/SELECT each tick.
  const probe = await probeStaleWork(db, stale);
  // A run still in flight has a deadline this sweep must be around to enforce. A signal buys ONE
  // tick, so re-arm the next one for as long as such a run exists — before the idle return below,
  // which a platform with only healthy in-flight runs takes. Bounded by the deadlines themselves:
  // the reaper fails anything that outlives them, so the run (and with it the signal) ends. A run
  // that outlives them anyway (a live heartbeat keeps it from ever going silent) stops counting at
  // LIVE_RUN_MAX_AGE_MS from its start, so it cannot hold the gate open indefinitely.
  if (probe.liveRuns) await signalPendingWork(env);
  const empty: ReapResult = { failedRunning: 0, failedQueued: 0, failedPaused: 0, requeuedCloud: 0, redispatchedHost: 0, parkAge: { stale: 0, unparked: 0 } };
  // MK-09-D2: this arm is not part of anyStale, so a recorded handoff that never
  // ticked is failed here even when the 15-minute queued probe is empty.
  const droppedHandoffs = probe.droppedHandoff ? await reapDroppedHandoffs(db, executionRepo, stale.droppedHandoff, nowMs) : [];
  if (!anyStale(probe) && droppedHandoffs.length === 0) {
    if (probe.lateSteerRetries) await retryPendingSteers(env, db, []);
    return empty;
  }

  // Hung HOST runs: a real long-lived process that went silent (crash / dropped
  // connection). Cloud runs (agent_host_id IS NULL) are handled below on a much
  // tighter deadline, so scope this to host runs only. Instead of failing the whole
  // batch blindly (failStaleBatch), pull the rows so each one can first be offered a
  // §4b fleet-failover re-dispatch; only the leftovers fail (below).
  const hostCandidates: HostCandidateRow[] = probe.hostRunning
    ? await pullHostCandidates(db, stale.hostRunning)
    : [];

  const hostFailed: HostCandidateRow[] = [];
  const hostFailedWithReason: ReapedRow[] = [];
  let redispatchedHost = 0;
  for (const row of hostCandidates) {
    if (await redispatchHostRun(env, db, executionRepo, row)) {
      redispatchedHost += 1;
    } else {
      hostFailed.push(row);
    }
  }

  // Hung CLOUD runs: the serverless background task was stopped at the ~30s wall
  // (or a container that booted then died) before writing a terminal status.
  // Before failing one at the 90s deadline, try to SELF-HEAL it: re-queue it ONCE
  // on the durable executor (CloudRunnerDO), which survives long multi-step runs.
  // Pull the candidates first (with task context the DO `/start` needs) so we can
  // decide per-row whether to re-dispatch or fail — see requeueCloudRun.
  // Keep these as typed Date values. `tsToMs` performs the explicit epoch conversion
  // used by the per-surface silence calculation, preserving millisecond precision.
  const cloudCandidates = !probe.cloudRunning ? [] : await pullCloudCandidates(db, stale.cloudRunning, nowMs);

  const cloudRunning: ReapedRow[] = [];
  let requeuedCloud = 0;
  const toFail = new Map<string, number[]>();
  for (const row of cloudCandidates) {
    // Per-surface silence ceiling: the SQL above pulls every cloud run stale past the
    // serverless 90s wall, but a long-lived executor (durable DO / container) heartbeats
    // only once per alarm tick and a tick legitimately spans one slow LLM step. Spare a
    // durable/container run still inside its (larger) ceiling — it is mid-completion,
    // NOT silent — so we don't reap a live tick (execution #136: a 93s LLM call reaped at
    // 90s, 2s before it returned). Only a genuinely stalled run (past 5 min) falls
    // through to self-heal/fail below.
    const lastActivityMs = tsToMs(row.updated_at ?? row.created_at);
    if (lastActivityMs != null && nowMs - lastActivityMs <= cloudSilenceCeilingMs(parseExecutor(row.payload))) {
      continue;
    }

    // Re-dispatch ONCE, idempotently. Skip (and fail) a run that has already been
    // re-queued by a prior sweep, has an open PR a re-run could double, or when no
    // durable runner is bound to retry on. The eligibility RULE is shared with the
    // read-path + container-crash self-heal so all detectors agree (cloudSelfHeal).
    const eligible = isSelfHealEligible({
      payload: row.payload,
      openPrCount: Number(row.open_pr_count),
      hasCloudRunner: !!env.CLOUD_RUNNER,
    });

    if (eligible && (await requeueCloudRun(env, db, row))) {
      requeuedCloud += 1;
      continue;
    }

    // Surface-aware reason: a run whose last activity outlasted the serverless wall
    // ran on a long-lived executor (durable/container) and crashed — don't claim a
    // 30s serverless timeout or tell the user to downgrade to a durable runtime.
    const reason = cloudOrphanReason(tsToMs(row.started_at ?? row.created_at), tsToMs(row.updated_at ?? row.created_at));
    const ids = toFail.get(reason) ?? [];
    ids.push(row.id);
    toFail.set(reason, ids);
  }

  // One UPDATE per distinct reason (in practice one or two), not one per row: the
  // reason text is the only per-row variable, so rows sharing it share a statement.
  for (const [reason, ids] of toFail) {
    const failed = await executionRepo.failWhere(and(inArray(executions.id, ids), eq(executions.status, 'running'))!, reason);
    cloudRunning.push(...failed);
  }

  // Fleet-failover leftovers: host runs that could not be safely re-dispatched. The
  // reason is per-row (an old host vs an unacknowledged intent vs a sequence gap), so
  // fail each with its specific §4b explanation — the human sees exactly why no
  // automatic re-run happened.
  for (const row of hostFailed) {
    const failed = await executionRepo.failWhere(and(eq(executions.id, row.id), eq(executions.status, 'running'))!, failoverReason(row));
    hostFailedWithReason.push(...failed);
  }

  // Dropped queue: submitted/pending but no agent ever took it.
  const queued: ReapedRow[] = probe.queued
    ? await failStaleBatch(executionRepo, stale.queued, 'Execution was never picked up by an agent within the dispatch window.')
    : [];

  // Abandoned agent QUESTION: a run parked on `ask_human` that nobody answered
  // within the (generous) paused deadline. Unlike the sweeps above this is not a
  // hung process — it is a ticket held hostage: `evaluateTaskAutoRun` and
  // `laneRequirementGate` both count a paused run as LIVE, so until this row goes
  // terminal the ticket can never auto-run again. Measured from `updated_at` so a
  // still-active back-and-forth on the question keeps the run alive.
  const paused: ReapedRow[] = probe.paused ? await failStaleBatch(executionRepo, stale.paused, PAUSED_ORPHAN_REASON) : [];

  // A full batch means a backlog remains: keep the next tick's gate open so it drains
  // promptly instead of waiting for the floor sweep.
  if ([hostFailedWithReason, queued, paused, cloudCandidates, droppedHandoffs].some((rows) => rows.length >= REAP_BATCH_LIMIT)) {
    await signalPendingWork(env);
  }

  // A reaped question is never going to be answered, so its resume record is now
  // dead weight: nothing will redispatch a terminal run, and leaving one row behind
  // per abandoned question grows the table forever. Dropping it is the pause's
  // symmetric cleanup — `resumePausedExecution` does the same on the happy path.
  // (The ticket deliberately STAYS in the needs-attention lane: nobody answered, so
  // it still needs a human.) Best-effort — never blocks the sweep.
  if (paused.length > 0) {
    await db.delete(executionPauseState)
      // A DECLARED cross-tenant write: this cron sweeps every tenant at once, and the
      // execution ids it just reaped ARE the access predicate — each one came from a
      // row this statement's sibling update above already owned.
      .where(acrossTenants(executionPauseState, 'scheduled_sweep', inArray(executionPauseState.executionId, paused.map((r) => r.id))))
      .catch((error) => reportCaughtError(error, { source: "application/runtime/staleExecutionReaper.ts", operation: "reapStaleExecutions", context: { logMessage: '[execution-reaper] paused resume-state cleanup failed', details: {
        executionIds: paused.map((r) => r.id),
        error: error instanceof Error ? `${error.name}: ${error.message}` : String(error),
      } } }));
  }

  // Mirror each reaped failure onto the Observability Logs/Timeline. A run that was
  // re-dispatched (host failover) is NOT terminal, so it gets no failure event; a run
  // that failed because re-dispatch was unsafe gets a dedicated tool name so "the
  // server refused an automatic re-run, a human must look" is distinguishable from a
  // plain timeout. Derived only from tool_audit_events.
  const reaped: { row: ReapedRow; toolName: string }[] = [
    ...cloudRunning.map((row) => ({ row, toolName: 'run.failed' })),
    ...queued.map((row) => ({ row, toolName: 'run.failed' })),
    ...droppedHandoffs.map((row) => ({ row, toolName: 'run.failed' })),
    ...hostFailedWithReason.map((row) => ({ row, toolName: 'run.failed' })),
    ...paused.map((row) => ({ row, toolName: 'run.paused_timeout' })),
  ];
  // One multi-row insert per chunk of REAP_BATCH_LIMIT (was one INSERT per reaped run).
  for (let i = 0; i < reaped.length; i += REAP_BATCH_LIMIT) {
    const chunk = reaped.slice(i, i + REAP_BATCH_LIMIT);
    try {
      await insertToolAudit(db, chunk.map(({ row: r, toolName }) => ({
        ...runFailureEventRow({ tenantId: r.tenant_id, agentHostId: r.agent_host_id, payload: r.payload, executionId: r.id, errorMessage: r.error_message }, toolName),
        ts: sql`now()`,
      })));
    } catch (error) {
      reportCaughtError(error, { source: "application/runtime/staleExecutionReaper.ts", operation: "reapStaleExecutions", context: { logMessage: '[execution-reaper] failure telemetry append failed', details: {
        executionIds: chunk.map(({ row }) => row.id),
        error: error instanceof Error ? `${error.name}: ${error.message}` : String(error),
      } } });
    }
  }

  // A reaped run is terminal, so its callback principal must stop authenticating —
  // the same revocation the happy-path finalize performs, done in bulk here because
  // these sweeps bypass it. Best-effort: the per-callback DB check already refuses a
  // terminal run, this keeps the principal rows honest.
  await revokeRunPrincipalsForExecutions(db, reaped.map(({ row }) => row.id))
    .catch((error) => reportCaughtError(error, { source: "application/runtime/staleExecutionReaper.ts", operation: "reapStaleExecutions", context: { logMessage: '[execution-reaper] principal revocation failed', details: {
      executionIds: reaped.map(({ row }) => row.id),
      error: error instanceof Error ? `${error.name}: ${error.message}` : String(error),
    } } }));

  // …and hand each reaped failure to the SAME fan-out RuntimeService.update fires for a FAILED run:
  // the task-lane sync + ticket metrics, the managed-board callback, manifest attribution, the audit
  // event and the narration into the ticket's linked Brain chats. The set-based UPDATEs above are the
  // only thing that differs from the canonical transition; without this a run that dies silently
  // (hung host, evicted cloud isolate, dropped queue, abandoned ask_human) left its ticket's metrics
  // and coordinator blind and its chat saying "started working on…" forever. Idempotent per execution
  // (run:{id}:failed), so racing the read-path reaper is harmless. Best-effort: never breaks the sweep.
  await settleFailures(reaped.flatMap(({ row }) => reapedRunOf(row)))
    .catch((error) => reportCaughtError(error, { source: "application/runtime/staleExecutionReaper.ts", operation: "reapStaleExecutions", context: { logMessage: '[execution-reaper] landed-effects fan-out failed', details: {
      executionIds: reaped.map(({ row }) => row.id),
      error: error instanceof Error ? `${error.name}: ${error.message}` : String(error),
    } } }));

  // A reaped run is terminal, so a steer still pending on it never reached it: it is
  // LATE and starts a follow-up run (lateSteerFollowUp.ts). The bulk updates above
  // bypass every per-surface chokepoint, so without this such a steer sat pending
  // forever. One query finds the (rare) reaped runs that hold one.
  const withSteers = await executionsWithPendingSteers(db, reaped.map(({ row }) => row.id))
    .catch((error) => {
      reportCaughtError(error, { source: "application/runtime/staleExecutionReaper.ts", operation: "reapStaleExecutions", context: { logMessage: '[execution-reaper] late-steer scan failed', details: { error: error instanceof Error ? `${error.name}: ${error.message}` : String(error) } } });
      return [] as number[];
    });
  for (const executionId of withSteers) await settleLateSteersSafely({ env, db }, { executionId });
  if (probe.lateSteerRetries) await retryPendingSteers(env, db, withSteers);

  // Same family of "reap a stuck state on the frequent tick": surface any ticket
  // parked on a run_workflow whose spawned workflow never settled past the
  // park-age cap. Best-effort + isolated so a failure here never breaks the
  // execution reaper above (and vice versa).
  let parkAge: ParkAgeTimeoutResult = { stale: 0, unparked: 0 };
  try {
    if (probe.parkAge) parkAge = await runParkAgeTimeoutSweep(env, nowMs);
  } catch (err) {
    reportCaughtError(err, { source: "application/runtime/staleExecutionReaper.ts", operation: "reapStaleExecutions", context: { logMessage: 'sweep failed', details: err } });
  }

  return {
    failedRunning: hostFailedWithReason.length + cloudRunning.length,
    failedQueued: queued.length + droppedHandoffs.length,
    failedPaused: paused.length,
    requeuedCloud,
    redispatchedHost,
    parkAge,
  };
}
