/**
 * The reaper's smaller sweep passes: the bounded fail-by-predicate UPDATE, the dropped
 * CloudRunner handoff pass and the pending-steer retry.
 */
import { and, inArray, type SQL } from 'drizzle-orm';
import type { Env } from '../../env';
import type { Db } from '../../infrastructure/database/connection';
import { executions } from '../../infrastructure/database/schema';
import { acrossTenants } from '../../infrastructure/database/tenantScope';
import type { ExecutionRepository } from '../../infrastructure/repositories/ExecutionRepository';
import { reportCaughtError } from '../observability/caughtErrorReporter';
import { signalPendingWork } from '../operations/workIndicators';
import { droppedHandoff, DROPPED_HANDOFF_REASON } from './handoffStartTimeout';
import { terminalExecutionsWithSteerRetries } from './lateSteerStore';
import { settleLateSteersSafely } from './lateSteerFollowUp';
import { REAP_BATCH_LIMIT } from './staleExecutionProbe';
import type { ReapedRow } from './reaperRows';

/**
 * MK-09-D2. A recorded CloudRunner handoff with no first tick, past the start-timeout,
 * fails closed. A later write (a tick) is not a drop — {@link droppedHandoff} is the rule.
 */
export async function reapDroppedHandoffs(db: Db, executionRepo: ExecutionRepository, droppedPredicate: SQL, nowMs: number): Promise<ReapedRow[]> {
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
      reportCaughtError(error, { source: 'application/runtime/reaperBatchSteps.ts', operation: 'reapDroppedHandoffs' });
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

export async function retryPendingSteers(env: Env, db: Db, alreadyTried: readonly number[]): Promise<void> {
  const pending = await terminalExecutionsWithSteerRetries(db, REAP_BATCH_LIMIT).catch((error) => {
    reportCaughtError(error, { source: 'application/runtime/reaperBatchSteps.ts', operation: 'retryPendingSteers' });
    return [];
  });
  const tried = new Set(alreadyTried);
  for (const scope of pending) {
    if (!tried.has(scope.executionId)) await settleLateSteersSafely({ env, db }, scope);
  }
  if (pending.length >= REAP_BATCH_LIMIT) await signalPendingWork(env);
}

/**
 * Fail at most {@link REAP_BATCH_LIMIT} rows matching `stalePredicate`. The predicate is
 * repeated on the outer WHERE so Postgres re-checks it against the row it locks — a run
 * that completed between the subquery's read and the update is left alone, exactly as
 * the old unbounded UPDATE behaved.
 */
export function failStaleBatch(executionRepo: ExecutionRepository, stalePredicate: SQL, errorMessage: string): Promise<ReapedRow[]> {
  return executionRepo.failWhere(stalePredicate, errorMessage, REAP_BATCH_LIMIT); // outcome rows recorded per batch by the repository
}
