/**
 * "May this workspace save one more canvas board?" — THE saved-board plan check.
 *
 * `POST /claim`, `POST /` and the sync importer for a new board
 * (`creation/sync/importSyncedCanvasBoard.ts`) all ask this exact question, and a plan
 * limit that is decided in three places is a limit that three paths disagree about. The
 * policy itself (`resolveCreationSessionQuota`, usage-limits-exempt users unlimited) lives in
 * the domain; this is the read that feeds it.
 */

import { and, eq, ne, sql } from 'drizzle-orm';
import { parsePlan } from '../../domain/tenant/effectivePlan';
import type { Env } from '../../env';
import type { Db } from '../../infrastructure/database/connection';
import { creationSessions } from '../../infrastructure/database/schema';
import { resolveUsageLimitsExemptFlag } from '../../infrastructure/auth/usageLimitsExemptFlag';
import { resolveTenantLimits } from '../../domain/tenant/tenantLimits';
import { resolveCreationSessionQuota, type CreationSessionQuota } from '../../domain/tenant/creationSessionQuota';
import { resolveTenantLimitsInput } from '../tenant/tenantPlanSnapshot';

export async function creationSessionQuota(
  db: Db,
  env: Env,
  input: { tenantId: number; userId: string },
): Promise<CreationSessionQuota> {
  const limitsInput = await resolveTenantLimitsInput(env, input.tenantId, db);
  const currentPlan = parsePlan(limitsInput.effectivePlan);
  const [row] = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(creationSessions)
    .where(and(eq(creationSessions.tenantId, input.tenantId), ne(creationSessions.status, 'deleted')));
  return resolveCreationSessionQuota({
    used: Number(row?.count ?? 0),
    planLimit: resolveTenantLimits(limitsInput).maxCreationSessions,
    currentPlan,
    limitsExempt: await resolveUsageLimitsExemptFlag(env, input.userId),
  });
}
