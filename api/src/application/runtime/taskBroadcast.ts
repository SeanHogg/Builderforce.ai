/**
 * taskBroadcast — fan a submitted run out to every connected host in the tenant (`POST /tasks/:taskId/broadcast`).
 *
 * The broadcast is a host delivery like any other, so its payload goes through THE strict-pin decision first
 * (`strictPinnedPayload`, D4): a caller's `modelStrict` never reaches a host — the server drops it and decides again, exactly
 * as for a pinned-host dispatch.
 */
import type { Env } from '../../env';
import type { Db } from '../../infrastructure/database/connection';
import { reportCaughtError } from '../observability/caughtErrorReporter';
import { strictPinnedPayload } from './dispatchStrictPin';
import { dispatchToAgentHost, getDispatchTargets, type DispatchMessage } from './hostDelivery';
import { storedPayloadOf, type ExecutionTaskRow, type SubmittedExecution } from './submittedExecution';

/** Whether each connected host took the broadcast frame. */
export type BroadcastDelivery = { agentHostId: number; delivered: boolean };

/** Deliver the run to every connected host, its payload carrying the server's strict-pin decision. */
export async function broadcastTaskToHosts(
  env: Env,
  db: Db,
  tenantId: number,
  run: {
    execution: SubmittedExecution;
    /** The caller's payload — only the fallback for the one `submit` stored (`storedPayloadOf`). */
    payload: string | undefined;
    task: Pick<ExecutionTaskRow, 'id' | 'title' | 'description'>;
  },
): Promise<BroadcastDelivery[]> {
  const [targets, payload] = await Promise.all([
    getDispatchTargets(db, tenantId, null),
    strictPinnedPayload(env, db, tenantId, storedPayloadOf(run.execution, run.payload)),
  ]);
  const message: DispatchMessage = {
    type: 'task.broadcast',
    executionId: run.execution.id,
    taskId: run.task.id,
    payload,
    task: { title: run.task.title, description: run.task.description },
  };
  return Promise.all(targets.map(async (agentHostId) => ({
    agentHostId,
    delivered: await dispatchToAgentHost(env, agentHostId, message).catch((error: unknown) => {
      reportCaughtError(error, {
        source: 'application/runtime/taskBroadcast.ts',
        operation: 'broadcastTaskToHosts',
        context: { logMessage: '[runtime-dispatch] broadcast delivery failed', details: { tenantId, agentHostId, executionId: run.execution.id, error } },
      });
      return false;
    }),
  })));
}
