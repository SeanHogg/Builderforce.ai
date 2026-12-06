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
 * This sweep (run on the frequent scheduled() tick) fails any non-terminal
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
 */

import { and, asc, eq, inArray, ne, sql, type SQL } from 'drizzle-orm';
import type { Env } from '../../env';
import { buildDatabase, type Db } from '../../infrastructure/database/connection';
import { executionPauseState, executions, pullRequests, tasks } from '../../infrastructure/database/schema';
import { insertToolAudit } from '../audit/toolAuditWrite';
import { acrossTenants, scopedToTenant } from '../../infrastructure/database/tenantScope';
import { asAgentHostId, asExecutionId, asTenantId } from '../../domain/shared/types';
import { buildRuntimeService } from '../../buildRuntimeService';
import { runFailureEventRow } from './recordRunFailureEvent';
import type { LandedRun } from './executionLandedEffects';
import { cloudOrphanReason, cloudSilenceCeilingMs, PAUSED_DEADLINE_MS, PAUSED_ORPHAN_REASON } from './orphanReasons';
import { buildExecutionRepository } from '../../buildExecutionRepository';
import type { ExecutionRepository, ReapedExecutionRow } from '../../infrastructure/repositories/ExecutionRepository';
import { markReaperRequeued, wasReaperRequeued, parseCloudAgentRef, parseExecutor } from './cloudDispatch';
import { isSelfHealEligible, buildDurableStartBody, dispatchDurableStart } from './cloudSelfHeal';
import { resolveParkAgeTimeoutMs, runParkAgeTimeoutSweep, type ParkAgeTimeoutResult } from '../maintenance/parkAgeTimeout';
import { anyStale, LIVE_RUN_MAX_AGE_MS, probeStaleWork, REAP_BATCH_LIMIT, stalePredicates } from './staleExecutionProbe';
import { signalPendingWork } from '../operations/workIndicators';
import { revokeRunPrincipalsForExecutions } from '../agentIdentity/agentRunIdentity';
import { executionsWithPendingSteers, terminalExecutionsWithSteerRetries } from './lateSteerStore';
import { settleLateSteersSafely } from './lateSteerFollowUp';
import { agentHosts } from '../../infrastructure/database/schema';
import { agentHostOnlineCondition } from '../../infrastructure/database/agentHostOnline';
import { siblingDatabase } from '../../infrastructure/database/connection';
import { dispatchToAgentHost, type DispatchMessage } from './hostDelivery';
import { parseWriteAheadSupport } from './writeAheadAllowlist';
import { assessWriteAheadRunState, loadWriteAheadRunState } from './writeAheadIntents';
import { HOST_FAILOVER_REDISPATCH_REASON, hostFailoverUnsafeReason } from './orphanReasons';
import { droppedHandoff, DROPPED_HANDOFF_REASON, HANDOFF_START_TIMEOUT_MS } from './handoffStartTimeout';

/** A self-hosted host run executing longer than this is treated as hung. */
export const RUNNING_DEADLINE_MS = 30 * 60_000; // 30 min
/** Candidate-pull floor for stale CLOUD runs: a cheap SQL prefilter that surfaces every
 *  cloud run silent for more than 90s. It is deliberately SMALLER than any real ceiling
 *  — each candidate is then held against {@link cloudSilenceCeilingMs} in the loop
 *  below, so a live durable/container tick mid-LLM-step is pulled here but spared
 *  there. Only the true ceiling decides a run's fate; this value just bounds the scan. */
export const CLOUD_RUNNING_DEADLINE_MS = 90_000; // 90s
/** Text match for a payload stamped `"executor":"github_actions"` (see
 *  `cloudDispatch.withExecutor`). A regex on the text column rather than a jsonb cast,
 *  so one malformed payload cannot throw the whole sweep. */
const GITHUB_ACTIONS_EXECUTOR = '"executor"[[:space:]]*:[[:space:]]*"github_actions"';

/**
 * The per-surface silence ceiling, in SQL. The 90s floor alone let up to
 * {@link REAP_BATCH_LIMIT} live durable/container runs (inside their larger ceiling)
 * fill the LIMIT, and the JS ceiling check then dropped them — so a crowd of live runs
 * starved the genuinely dead ones out of every batch. With the ceiling in the WHERE,
 * LIMIT counts only reapable rows. Same rule as {@link cloudSilenceCeilingMs}: the
 * GitHub Actions ceiling for a run stamped on that executor, the long-lived ceiling
 * for every other (or unstamped) one.
 */
export function cloudPastCeiling(nowMs: number): SQL {
  const githubCutoff = new Date(nowMs - cloudSilenceCeilingMs('github_actions')).toISOString();
  const longLivedCutoff = new Date(nowMs - cloudSilenceCeilingMs(undefined)).toISOString();
  return sql`coalesce(${executions.updatedAt}, ${executions.createdAt}) < (case when coalesce(${executions.payload}, '') ~ ${GITHUB_ACTIONS_EXECUTOR} then ${githubCutoff} else ${longLivedCutoff} end)::timestamp`;
}

/** A run never picked up by any agent within this window is treated as dropped. */
export const QUEUED_DEADLINE_MS = 15 * 60_000; // 15 min
/** A run PAUSED on an `ask_human` question whose answer never came. Deliberately
 *  generous (72h — a question raised on Friday is still answerable Monday); the
 *  policy + message live with the other orphan reasons so the read-path repair
 *  ({@link ../runtime/RuntimeService}) applies the identical deadline. Re-exported
 *  here so all four reaper deadlines read together. */
export { PAUSED_DEADLINE_MS } from './orphanReasons';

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
    ? await db
        .select({
          id: executions.id,
          tenant_id: executions.tenantId,
          agent_host_id: executions.agentHostId,
          cloud_agent_ref: executions.cloudAgentRef,
          payload: executions.payload,
          error_message: executions.errorMessage,
          task_id: tasks.id,
          task_title: tasks.title,
        })
        .from(executions)
        .innerJoin(tasks, eq(tasks.id, executions.taskId))
        .where(stale.hostRunning)
        .limit(REAP_BATCH_LIMIT)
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
  // Oldest-silent first + bounded: the runs past their ceiling are the oldest, so a
  // crowd of live durable runs inside the 90s floor can never crowd them out of the batch.
  const cloudCandidates: CloudCandidateRow[] = !probe.cloudRunning ? [] : await db
    .select({
      id: executions.id,
      tenant_id: executions.tenantId,
      agent_host_id: executions.agentHostId,
      payload: executions.payload,
      error_message: executions.errorMessage,
      started_at: executions.startedAt,
      created_at: executions.createdAt,
      updated_at: executions.updatedAt,
      task_id: tasks.id,
      task_title: tasks.title,
      task_description: tasks.description,
      project_id: tasks.projectId,
      cloud_agent_ref: executions.cloudAgentRef,
      // The outer-row reference interpolates the TABLE, not the column: Drizzle drops
      // the table qualifier on an interpolated Column in a single-table select, which
      // would let the correlated `pr.task_id = "id"` bind to pull_requests' own column.
      open_pr_count: sql<number | string>`(select count(*) from ${pullRequests} pr
              where pr.task_id = ${tasks}.id and pr.status <> 'merged' and pr.status <> 'closed')`,
    })
    .from(executions)
    .innerJoin(tasks, eq(tasks.id, executions.taskId))
    .where(and(stale.cloudRunning, cloudPastCeiling(nowMs)))
    .orderBy(asc(sql`coalesce(${executions.updatedAt}, ${executions.createdAt})`))
    .limit(REAP_BATCH_LIMIT);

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
    reportCaughtError(err, { source: "application/runtime/staleExecutionReaper.ts", operation: "reapStaleExecutions", context: { logMessage: '[cron:park-age] sweep failed', details: err } });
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

/**
 * Fail at most {@link REAP_BATCH_LIMIT} rows matching `stalePredicate`. The predicate is
 * repeated on the outer WHERE so Postgres re-checks it against the row it locks — a run
 * that completed between the subquery's read and the update is left alone, exactly as
 * the old unbounded UPDATE behaved.
 */
/**
 * MK-09-D2. A recorded CloudRunner handoff with no first tick, past the start-timeout,
 * fails closed. A later write (a tick) is not a drop — {@link droppedHandoff} is the rule.
 */
async function reapDroppedHandoffs(db: Db, executionRepo: ExecutionRepository, droppedPredicate: SQL, nowMs: number): Promise<ReapedRow[]> {
  // The probe's own `droppedHandoff` predicate, so the probe and this read test exactly the same condition.
  const rows = await db
    .select({
      id: executions.id,
      payload: executions.payload,
      status: executions.status,
      updated_at: executions.updatedAt,
    })
    .from(executions)
    .where(acrossTenants(executions, 'scheduled_sweep', droppedPredicate))
    .limit(REAP_BATCH_LIMIT)
    .catch((error): { id: number; payload: string | null; status: string; updated_at: Date | null }[] => {
      // The drop sweep is one pass of the reaper: a failed read is reported and the other passes still run.
      reportCaughtError(error, { source: 'application/runtime/staleExecutionReaper.ts', operation: 'reapDroppedHandoffs' });
      return [];
    });
  const ids: number[] = [];
  for (const row of rows) {
    const updatedAtMs = row.updated_at instanceof Date ? row.updated_at.getTime() : row.updated_at ? Date.parse(String(row.updated_at)) : null;
    if (droppedHandoff({ payload: row.payload, status: row.status, nowMs, updatedAtMs }).fail) ids.push(row.id);
  }
  if (ids.length === 0) return [];
  // Re-check the first-tick marker and heartbeat at the write. A runner can
  // start after the candidate read while its status is still in flight.
  return executionRepo.failWhere(
    and(inArray(executions.id, ids), droppedPredicate)!,
    DROPPED_HANDOFF_REASON,
  );
}

async function retryPendingSteers(env: Env, db: Db, alreadyTried: readonly number[]): Promise<void> {
  const pending = await terminalExecutionsWithSteerRetries(db, REAP_BATCH_LIMIT).catch((error) => {
    reportCaughtError(error, { source: 'application/runtime/staleExecutionReaper.ts', operation: 'retryPendingSteers' });
    return [];
  });
  const tried = new Set(alreadyTried);
  for (const scope of pending) {
    if (!tried.has(scope.executionId)) await settleLateSteersSafely({ env, db }, scope);
  }
  if (pending.length >= REAP_BATCH_LIMIT) await signalPendingWork(env);
}

function failStaleBatch(executionRepo: ExecutionRepository, stalePredicate: SQL, errorMessage: string): Promise<ReapedRow[]> {
  return executionRepo.failWhere(stalePredicate, errorMessage, REAP_BATCH_LIMIT); // outcome rows recorded per batch by the repository
}

/** The snake_case row a reap UPDATE returns - the telemetry mirror, the lifecycle fan-out and the self-heal re-dispatch read these keys. */
type ReapedRow = ReapedExecutionRow;

/**
 * A reaped row as the shared fan-out reads it. A run with no ticket has no lane, metrics or chat to
 * notify, so it yields nothing. A cloud run's agent attribution lives in its payload, not a column.
 */
function reapedRunOf(row: ReapedRow): Array<LandedRun & { errorMessage: string | null }> {
  if (row.task_id == null) return [];
  return [{
    id: row.id, tenantId: row.tenant_id, taskId: Number(row.task_id), payload: row.payload,
    cloudAgentRef: row.cloud_agent_ref ?? parseCloudAgentRef(row.payload ?? undefined) ?? null,
    agentHostId: row.agent_host_id, errorMessage: row.error_message,
  }];
}

/** A stale cloud run + the task context the durable executor needs to resume it. */
interface CloudCandidateRow extends ReapedRow {
  started_at: Date | null;
  created_at: Date | null;
  updated_at: Date | null;
  task_id: number;
  task_title: string;
  task_description: string | null;
  project_id: number;
  cloud_agent_ref: string | null;
  open_pr_count: number | string;
}

/** A stranded self-hosted run + the task context the failover re-dispatch relays. */
interface HostCandidateRow extends ReapedRow {
  task_title: string | null;
}

/**
 * PRD 39 §4b — attempt a fleet-failover re-dispatch of ONE stranded self-hosted run
 * onto another online host in its tenant. Returns true ONLY when a second host was
 * online, the write-ahead rule proved nothing unsafe ran (advertised support + no
 * held non-allowlisted intent + a gap-free sequence), and the run was actually
 * re-marked `submitted` and delivered. Anything else returns false so the caller
 * fails the run with the recorded reason. ONCE-only: re-dispatch reuses the same
 * `reaperRequeued` payload flag as the cloud self-heal, so a run is never
 * re-dispatched twice.
 */
async function redispatchHostRun(env: Env, db: Db, executionRepo: ExecutionRepository, row: HostCandidateRow): Promise<boolean> {
  const advertised = parseWriteAheadSupport(row.payload) != null;
  // Only a write-ahead host is even a candidate; old hosts are failed exactly as today.
  if (!advertised) return false;

  // The write-ahead intent log lives on the OPERATIONAL endpoint (tool_audit_events
  // does), so read it through the sibling handle, never the core one.
  const opDb = siblingDatabase(env, db, 'operational');
  const state = await loadWriteAheadRunState(opDb, row.id);
  const decision = assessWriteAheadRunState(advertised, state);
  if (!decision.safeToRedispatch) {
    failoverRefusals.set(row.id, hostFailoverUnsafeReason(decision.reason));
    return false;
  }

  // ONCE-only: a run already re-dispatched/re-queued once never is again — the same
  // payload flag the cloud self-heal uses, so the two paths agree.
  if (wasReaperRequeued(row.payload)) {
    failoverRefusals.set(row.id, hostFailoverUnsafeReason('the run was already re-dispatched once'));
    return false;
  }

  // Failover target: another ONLINE host in the SAME tenant, never the dead one —
  // `dispatchCloudRun` finds online hosts through `agentHostOnlineCondition`; reusing it
  // keeps "online" meaning the same thing everywhere.
  const deadHostId = row.agent_host_id;
  const target = await pickFailoverHost(db, row.tenant_id, deadHostId);
  if (target == null) {
    failoverRefusals.set(row.id, hostFailoverUnsafeReason(deadHostId == null ? 'the run has no host to fail over from' : 'no other host in the tenant is online'));
    return false;
  }

  // Persist the once-only flag BEFORE re-dispatch so a mid-dispatch crash cannot loop.
  const requeuedPayload = await persistRequeuedFlag(db, row);

  const delivered = await dispatchToAgentHost(env, target, hostRedispatchMessage(row, requeuedPayload));
  if (!delivered) return false;

  // Flip the stranded row back to submitted so the failover host can claim and re-run it —
  // through the repository's guarded transition, so a run that landed meanwhile stays landed.
  await executionRepo.redispatchToHost(asExecutionId(row.id), asTenantId(row.tenant_id), asAgentHostId(target));

  // Explain the resurrection on the Observability timeline so it is not silent.
  try {
    await insertToolAudit(db, {
      tenantId: row.tenant_id,
      agentHostId: target,
      executionId: row.id,
      sessionKey: 'exec:' + row.id,
      toolName: 'runtime.host_redispatch',
      category: 'planning',
      result: HOST_FAILOVER_REDISPATCH_REASON,
      ts: sql`now()`,
    });
  } catch (error) {
    reportCaughtError(error, { source: 'application/runtime/staleExecutionReaper.ts', operation: 'redispatchHostRun', context: { logMessage: '[execution-reaper] host-failover telemetry append failed', details: {
      tenantId: row.tenant_id,
      executionId: row.id,
      error: error instanceof Error ? `${error.name}: ${error.message}` : String(error),
    } } });
  }
  return true;
}

/**
 * Stamp the ONCE-only `reaperRequeued` flag on a still-RUNNING run's payload and return the
 * stamped payload — shared by the host-failover re-dispatch and the cloud self-heal so both
 * paths persist the flag the same way. A payload-only write (no status), scoped to the row's
 * own tenant; the id binds first.
 */
async function persistRequeuedFlag(db: Db, row: Pick<ReapedRow, 'id' | 'tenant_id' | 'payload'>): Promise<string> {
  const requeuedPayload = markReaperRequeued(row.payload);
  await db
    .update(executions)
    .set({ payload: requeuedPayload, updatedAt: sql`now()` })
    .where(and(eq(executions.id, row.id), scopedToTenant(executions, row.tenant_id, eq(executions.status, 'running'))));
  return requeuedPayload;
}

/** Per-run record of WHY a failover re-dispatch was refused, surfaced as the failure reason. */
const failoverRefusals = new Map<number, string>();

/** The §4b failure reason for a stranded host run that was not re-dispatched. */
function failoverReason(row: HostCandidateRow): string {
  return failoverRefusals.get(row.id) ?? 'Execution timed out — the agent did not report completion (host crash or dropped connection).';
}

/** Another ONLINE host in the tenant (never the dead one), via the shared predicate. */
async function pickFailoverHost(db: Db, tenantId: number, deadHostId: number | null): Promise<number | null> {
  const rows = await db
    .select({ id: agentHosts.id })
    .from(agentHosts)
    .where(
      and(
        eq(agentHosts.tenantId, tenantId),
        agentHostOnlineCondition(),
        deadHostId == null ? undefined : ne(agentHosts.id, deadHostId),
      ),
    )
    .limit(1);
  return rows[0]?.id ?? null;
}

/** The relay frame that offers a stranded run to its failover host (task context joined). */
function hostRedispatchMessage(row: HostCandidateRow, payload: string): DispatchMessage {
  return {
    type: 'task.assign',
    executionId: row.id,
    taskId: row.task_id ?? 0,
    payload,
    task: { title: row.task_title ?? '' },
  };
}

/** Parse a timestamp column (ISO string or null) to epoch ms, or null when absent
 *  / unparseable — so the reason picker falls back to the serverless message. */
function tsToMs(ts: Date | string | null | undefined): number | null {
  if (!ts) return null;
  const ms = ts instanceof Date ? ts.getTime() : Date.parse(ts);
  return Number.isFinite(ms) ? ms : null;
}

/**
 * Re-queue an orphaned cloud run on the durable executor (CloudRunnerDO) exactly
 * once. We DON'T pass `artifacts`: the DO's prepareCloudRun re-reads the repo, so
 * the retry reconciles against whatever the dead run already wrote instead of
 * blindly re-creating it. The `reaperRequeued` flag is persisted to the payload
 * BEFORE kickoff so even a crash mid-dispatch can't cause a second retry. Returns
 * true only when the DO accepted the run (it flips the row back to `running`);
 * any failure returns false so the caller fails the run with CLOUD_ORPHAN_REASON.
 */
async function requeueCloudRun(env: Env, db: Db, row: CloudCandidateRow): Promise<boolean> {
  if (!env.CLOUD_RUNNER) return false;

  // Persist the one-retry flag first — its absence is the only thing that makes a
  // run eligible, so writing it up-front is what guarantees "at most one retry".
  const requeuedPayload = await persistRequeuedFlag(db, row);

  // Shared dispatch contract + kickoff (cloudSelfHeal) so the durable `/start` body
  // matches every other self-heal path.
  const ok = await dispatchDurableStart(env, row.id, buildDurableStartBody({
    executionId: row.id,
    tenantId: row.tenant_id,
    projectId: row.project_id,
    taskId: row.task_id,
    taskTitle: row.task_title,
    taskDescription: row.task_description,
    cloudAgentRef: row.cloud_agent_ref,
    payload: requeuedPayload,
  }));
  if (!ok) return false;

  // Surface the self-heal on the Observability timeline so the gap (a run that
  // looked dead) is explained rather than silently resurrected.
  try {
    await insertToolAudit(db, {
      tenantId: row.tenant_id,
      agentHostId: null,
      cloudAgentRef: row.cloud_agent_ref,
      executionId: row.id,
      sessionKey: 'exec:' + row.id,
      toolName: 'runtime.requeue',
      category: 'planning',
      result: 'Orphaned cloud run re-queued once on the durable executor (CloudRunnerDO) to run to completion.',
      ts: sql`now()`,
    });
  } catch (error) {
    reportCaughtError(error, { source: "application/runtime/staleExecutionReaper.ts", operation: "requeueCloudRun", context: { logMessage: '[execution-reaper] requeue telemetry append failed', details: {
      tenantId: row.tenant_id,
      executionId: row.id,
      error: error instanceof Error ? `${error.name}: ${error.message}` : String(error),
    } } });
  }
  return true;
}
