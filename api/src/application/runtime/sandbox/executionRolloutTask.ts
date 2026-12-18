import { eq } from 'drizzle-orm';
import type { Db } from '../../../infrastructure/database/connection';
import { executions, tasks } from '../../../infrastructure/database/schema';
import { acrossTenants, scopedToTenant } from '../../../infrastructure/database/tenantScope';

/** Who may resolve an execution: the authenticated tenant, or a verified signed preview link. */
export type ExecutionRefScope = { tenantId: number } | 'share_token';

/** What an execution belongs to: its task, that task's project, and the execution's tenant. */
export interface ExecutionTaskRef {
  taskId: number;
  projectId: number;
  tenantId: number;
}

/**
 * THE execution → task → project resolution. Scoped to the caller's tenant, or — for an
 * execution ID taken from a VERIFIED signed preview link — declared cross-tenant under
 * `share_token`, in which case the returned `tenantId` is the execution's own tenant.
 */
export async function executionTaskRef(
  db: Db, executionId: number, scope: ExecutionRefScope,
): Promise<ExecutionTaskRef | undefined> {
  const byExecution = eq(executions.id, executionId);
  const [row] = await db
    .select({ taskId: executions.taskId, projectId: tasks.projectId, tenantId: executions.tenantId })
    .from(executions)
    .innerJoin(tasks, eq(tasks.id, executions.taskId))
    .where(scope === 'share_token'
      ? acrossTenants(executions, 'share_token', byExecution)
      : scopedToTenant(executions, scope.tenantId, byExecution))
    .limit(1);
  return row ?? undefined;
}

/** Use the authenticated tenant, or the execution ID from a verified signed preview link. */
export async function taskIdForRolloutExecution(
  db: Db, executionId: number, scope: ExecutionRefScope,
): Promise<number | undefined> {
  return (await executionTaskRef(db, executionId, scope))?.taskId;
}
