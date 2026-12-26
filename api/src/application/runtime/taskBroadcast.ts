/**
 * taskBroadcast — fan a submitted run out to the tenant's connected hosts (`POST /tasks/:taskId/broadcast`): the ones a
 * manager registered and the submitter's own.
 *
 * The broadcast is a host delivery like any other, so its payload goes through THE strict-pin decision first
 * (`strictPinnedPayload`, D4): a caller's `modelStrict` never reaches a host — the server drops it and decides again, exactly
 * as for a pinned-host dispatch.
 */
import { and, eq } from 'drizzle-orm';
import type { Env } from '../../env';
import type { Db } from '../../infrastructure/database/connection';
import { projects, tasks } from '../../infrastructure/database/schema';
import { reportCaughtError } from '../observability/caughtErrorReporter';
import { strictPinnedPayload } from './dispatchStrictPin';
import { dispatchToAgentHost, getDispatchTargets, type DispatchMessage } from './hostDelivery';
import { storedPayloadOf, type ExecutionTaskRow, type SubmittedExecution } from './submittedExecution';
import { dispatchWritePaths } from './cloudAgent/runWritePaths';
import { agentHostMayRun } from './runHostBinding';

/** Whether each connected host took the broadcast frame. */
export type BroadcastDelivery = { agentHostId: number; delivered: boolean };

/** Why a ticket may not be broadcast to on-prem hosts — the closed reason codes. */
export type BroadcastRefusal = { code: 'write_scoped'; error: string };

/**
 * Asked BEFORE a broadcast run is submitted. A write-scoped ticket (HOST-G015: its
 * `tasks.write_paths`, or a payload allowlist) runs only where the scope is enforced, and
 * a broadcast goes ONLY to on-prem hosts, which enforce nothing — so it is refused, by the
 * same predicate the dispatcher routes by (`runHostBinding.agentHostMayRun`).
 */
async function broadcastRefusal(
  db: Db, tenantId: number, task: { id: number; writePaths?: unknown }, payload: string | undefined,
): Promise<BroadcastRefusal | null> {
  const writeScoped = (await dispatchWritePaths(db, tenantId, task, payload)) !== null;
  if (agentHostMayRun(writeScoped)) return null;
  return { code: 'write_scoped', error: 'This ticket may write only under a fixed folder, which only a cloud run enforces, so it cannot be broadcast to on-prem hosts. Run it in the cloud instead.' };
}

/**
 * The tenant's ticket for `POST /tasks/:taskId/broadcast` (the row the approval gate and
 * the host frame read), or why it may not be broadcast: 404 when the tenant has no such
 * ticket, 409 with a {@link BroadcastRefusal} when it is write-scoped. The route's one
 * call before the approval gate (round 5, L8).
 */
export async function broadcastTaskFor(db: Db, tenantId: number, taskId: number, payload: string | undefined) {
  const [task] = await db
    .select({
      id: tasks.id, title: tasks.title, description: tasks.description, priority: tasks.priority,
      projectId: tasks.projectId, assignedAgentHostId: tasks.assignedAgentHostId, writePaths: tasks.writePaths,
    })
    .from(tasks)
    .innerJoin(projects, eq(projects.id, tasks.projectId))
    .where(and(eq(tasks.id, taskId), eq(projects.tenantId, tenantId)));
  if (!task) return { ok: false as const, status: 404 as const, error: 'Task not found' };
  const refusal = await broadcastRefusal(db, tenantId, task, payload);
  return refusal ? { ok: false as const, status: 409 as const, refusal } : { ok: true as const, task };
}

/** Deliver the run to every connected host its submitter may use, its payload carrying the server's strict-pin decision. */
export async function broadcastTaskToHosts(
  env: Env,
  db: Db,
  tenantId: number,
  run: {
    execution: SubmittedExecution;
    /** The caller's payload — only the fallback for the one `submit` stored (`storedPayloadOf`). */
    payload: string | undefined;
    /** Who broadcast it: the run goes to trusted hosts and to this person's own. */
    submittedBy?: string | null;
    task: Pick<ExecutionTaskRow, 'id' | 'title' | 'description'>;
  },
): Promise<BroadcastDelivery[]> {
  const [targets, payload] = await Promise.all([
    getDispatchTargets(db, tenantId, null, run.submittedBy),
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
