/**
 * Use cases: read executions. The by-id, by-task and active-by-tasks reads go through the orphan
 * repair ({@link reapIfOrphaned}) so a dead run never reads back as live; tenant and session lists
 * are plain reads.
 */
import type { Execution } from '../../domain/execution/Execution';
import { NotFoundError } from '../../domain/shared/errors';
import { asExecutionId, asTaskId, asTenantId, type ExecutionStatus } from '../../domain/shared/types';
import { reapIfOrphaned } from './reapOrphanedExecution';
import type { RuntimeDeps } from './runtimeDeps';

export async function getExecution(deps: RuntimeDeps, id: number): Promise<Execution> {
  const e = await deps.executions.findById(asExecutionId(id));
  if (!e) throw new NotFoundError('Execution', id);
  return reapIfOrphaned(deps, e);
}

/** `slim` skips the `result` blob — liveness/breaker readers (auto-run evaluator, dispatch
 *  gate, lane gate) never read it. History is bounded per ticket (see ExecutionRepository). */
export async function listExecutionsByTask(deps: RuntimeDeps, taskId: number, opts: { slim?: boolean } = {}): Promise<Execution[]> {
  const list = await deps.executions.findByTask(asTaskId(taskId), opts);
  return Promise.all(list.map((e) => reapIfOrphaned(deps, e)));
}

/** Non-terminal executions across MANY tasks in one scan (reaped for orphans),
 *  so a coordinator can decide "does this ticket still have a live run?" without
 *  a listByTask() round-trip per task. */
export async function listActiveExecutionsByTasks(
  deps: RuntimeDeps,
  taskIds: number[],
  nonTerminalStatuses: ExecutionStatus[],
): Promise<Execution[]> {
  if (taskIds.length === 0) return [];
  const list = await deps.executions.findByTasksAndStatuses(
    taskIds.map(asTaskId),
    nonTerminalStatuses,
    { slim: true },
  );
  return Promise.all(list.map((e) => reapIfOrphaned(deps, e)));
}

export async function listExecutionsByTenant(deps: RuntimeDeps, tenantId: number, limit?: number): Promise<Execution[]> {
  return deps.executions.findByTenant(asTenantId(tenantId), limit);
}

export async function listExecutionsBySession(deps: RuntimeDeps, tenantId: number, sessionId: string, limit?: number): Promise<Execution[]> {
  return deps.executions.findBySession(asTenantId(tenantId), sessionId, limit);
}
