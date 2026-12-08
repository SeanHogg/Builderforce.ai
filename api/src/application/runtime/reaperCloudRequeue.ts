/**
 * The reaper's ONCE-only self-heal for an orphaned cloud run: stamp the `reaperRequeued`
 * flag and re-queue the run on the durable executor. The flag write is shared with the
 * host-failover re-dispatch (`hostFailoverRedispatch.ts`).
 */
import { and, eq, sql } from 'drizzle-orm';
import type { Env } from '../../env';
import type { Db } from '../../infrastructure/database/connection';
import { executions } from '../../infrastructure/database/schema';
import { scopedToTenant } from '../../infrastructure/database/tenantScope';
import { reportCaughtError } from '../observability/caughtErrorReporter';
import { insertToolAudit } from '../audit/toolAuditWrite';
import { markReaperRequeued } from './cloudDispatch';
import { buildDurableStartBody, dispatchDurableStart } from './cloudSelfHeal';
import type { CloudCandidateRow, ReapedRow } from './reaperRows';

/**
 * Stamp the ONCE-only `reaperRequeued` flag on a still-RUNNING run's payload and return the
 * stamped payload — shared by the host-failover re-dispatch and the cloud self-heal so both
 * paths persist the flag the same way. A payload-only write (no status), scoped to the row's
 * own tenant; the id binds first.
 */
export async function persistRequeuedFlag(db: Db, row: Pick<ReapedRow, 'id' | 'tenant_id' | 'payload'>): Promise<string> {
  const requeuedPayload = markReaperRequeued(row.payload);
  await db
    .update(executions)
    .set({ payload: requeuedPayload, updatedAt: sql`now()` })
    .where(and(eq(executions.id, row.id), scopedToTenant(executions, row.tenant_id, eq(executions.status, 'running'))));
  return requeuedPayload;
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
export async function requeueCloudRun(env: Env, db: Db, row: CloudCandidateRow): Promise<boolean> {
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
    reportCaughtError(error, { source: "application/runtime/reaperCloudRequeue.ts", operation: "requeueCloudRun", context: { logMessage: '[execution-reaper] requeue telemetry append failed', details: {
      tenantId: row.tenant_id,
      executionId: row.id,
      error: error instanceof Error ? `${error.name}: ${error.message}` : String(error),
    } } });
  }
  return true;
}
