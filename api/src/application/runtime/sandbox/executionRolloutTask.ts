import { eq } from 'drizzle-orm';
import type { Db } from '../../../infrastructure/database/connection';
import { executions } from '../../../infrastructure/database/schema';
import { acrossTenants, scopedToTenant } from '../../../infrastructure/database/tenantScope';

/** Use the authenticated tenant, or the execution ID from a verified signed preview link. */
export async function taskIdForRolloutExecution(
  db: Db, executionId: number, scope: { tenantId: number } | 'share_token',
): Promise<number | undefined> {
  const byExecution = eq(executions.id, executionId);
  const [run] = await db.select({ taskId: executions.taskId }).from(executions)
    .where(scope === 'share_token'
      ? acrossTenants(executions, 'share_token', byExecution)
      : scopedToTenant(executions, scope.tenantId, byExecution))
    .limit(1);
  return run?.taskId ?? undefined;
}
