/**
 * PRD 39 §4b — the reaper's fleet-failover re-dispatch of a stranded self-hosted run
 * onto another online host in its tenant, and the reason recorded when it is refused.
 */
import { and, eq, ne, sql } from 'drizzle-orm';
import type { Env } from '../../env';
import { siblingDatabase, type Db } from '../../infrastructure/database/connection';
import { agentHosts } from '../../infrastructure/database/schema';
import { agentHostOnlineCondition } from '../../infrastructure/database/agentHostOnline';
import { asAgentHostId, asExecutionId, asTenantId } from '../../domain/shared/types';
import type { ExecutionRepository } from '../../infrastructure/repositories/ExecutionRepository';
import { reportCaughtError } from '../observability/caughtErrorReporter';
import { insertToolAudit } from '../audit/toolAuditWrite';
import { wasReaperRequeued } from './cloudDispatch';
import { dispatchToAgentHost, type DispatchMessage } from './hostDelivery';
import { strictPinnedPayload } from './dispatchStrictPin';
import { parseWriteAheadSupport } from './writeAheadAllowlist';
import { assessWriteAheadRunState, loadWriteAheadRunState } from './writeAheadIntents';
import { HOST_FAILOVER_REDISPATCH_REASON, hostFailoverUnsafeReason } from './orphanReasons';
import { persistRequeuedFlag } from './reaperCloudRequeue';
import type { HostCandidateRow } from './reaperRows';

/** Per-run record of WHY a failover re-dispatch was refused, surfaced as the failure reason. */
const failoverRefusals = new Map<number, string>();

/** The §4b failure reason for a stranded host run that was not re-dispatched. */
export function failoverReason(row: HostCandidateRow): string {
  return failoverRefusals.get(row.id) ?? 'Execution timed out — the agent did not report completion (host crash or dropped connection).';
}

/**
 * Attempt a fleet-failover re-dispatch of ONE stranded self-hosted run
 * onto another online host in its tenant. Returns true ONLY when a second host was
 * online, the write-ahead rule proved nothing unsafe ran (advertised support + no
 * held non-allowlisted intent + a gap-free sequence), and the run was actually
 * re-marked `submitted` and delivered. Anything else returns false so the caller
 * fails the run with the recorded reason. ONCE-only: re-dispatch reuses the same
 * `reaperRequeued` payload flag as the cloud self-heal, so a run is never
 * re-dispatched twice.
 */
export async function redispatchHostRun(env: Env, db: Db, executionRepo: ExecutionRepository, row: HostCandidateRow): Promise<boolean> {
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
  // The re-delivered run's strictness is the server's decision again (D4), never the stored payload's `modelStrict`:
  // `strictPinnedPayload` strips any stamp and re-decides it by the one strict-pin rule.
  const redelivered = (await strictPinnedPayload(env, db, row.tenant_id, requeuedPayload)) ?? requeuedPayload;

  const delivered = await dispatchToAgentHost(env, target, hostRedispatchMessage(row, redelivered));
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
    reportCaughtError(error, { source: 'application/runtime/hostFailoverRedispatch.ts', operation: 'redispatchHostRun', context: { logMessage: '[execution-reaper] host-failover telemetry append failed', details: {
      tenantId: row.tenant_id,
      executionId: row.id,
      error: error instanceof Error ? `${error.name}: ${error.message}` : String(error),
    } } });
  }
  return true;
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
