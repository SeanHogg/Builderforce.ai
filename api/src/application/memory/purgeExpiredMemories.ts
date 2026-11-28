/**
 * Delete every lapsed fact from BOTH memory stores. Housekeeping only — recall already
 * excludes expired rows in SQL, so this reclaims space and keeps the governance view
 * honest; correctness never depends on it having run. Wired into the retention sweep.
 *
 * A removed project fact takes its knowledge-graph relations with it and bumps its
 * project's knowledge version (PRD 38 §8.3), via {@link retireRelationsOfRemovedFacts}.
 */
import { and, eq, inArray, sql } from 'drizzle-orm';
import { agentMemory, projectFacts } from '../../infrastructure/database/schema';
import { bumpCacheVersion } from '../../infrastructure/cache/readThroughCache';
import type { Db } from '../../infrastructure/database/connection';
import type { Env } from '../../env';
import { retireRelationsOfRemovedFacts } from '../knowledge/retireFacts';
import { memoryVersionKey } from './memoryCacheVersion';
import { IMPORTED_PROJECT_MEMORY_KEY_PATTERN } from './projectMemoryKeys';
import { mutateProjectMemoryFacts } from './projectMemoryFactProjection';
import { acrossTenants, scopedToTenant } from '../../infrastructure/database/tenantScope';
import { reportCaughtError } from '../observability/caughtErrorReporter';

const projectedKey = sql`${projectFacts.key} ~ ${IMPORTED_PROJECT_MEMORY_KEY_PATTERN}`;

async function purgeExpiredImportedProjectFacts(env: Env, db: Db, now: Date, tenantId?: number) {
  const expired = sql`${projectFacts.expiresAt} <= ${now}`;
  const candidates = await db.select({ tenantId: projectFacts.tenantId, projectId: projectFacts.projectId, key: projectFacts.key })
    .from(projectFacts).where(tenantId == null
      ? acrossTenants(projectFacts, 'scheduled_sweep', expired, projectedKey)
      : scopedToTenant(projectFacts, tenantId, expired, projectedKey));
  const groups = new Map<string, { tenantId: number; projectId: number; keys: string[] }>();
  for (const candidate of candidates) {
    const id = `${candidate.tenantId}:${candidate.projectId}`;
    const group = groups.get(id) ?? { tenantId: candidate.tenantId, projectId: candidate.projectId, keys: [] };
    group.keys.push(candidate.key);
    groups.set(id, group);
  }
  const removed: typeof candidates = [];
  for (const group of groups.values()) {
    try {
      const rows = await mutateProjectMemoryFacts({ db, env, ...group, actorId: null, skipVersionBump: true }, async (handle) => {
        // Recheck expiry under the owner's lock. A concurrent remember may have refreshed the row.
        const result = await handle.delete(projectFacts).where(scopedToTenant(projectFacts, group.tenantId,
          eq(projectFacts.projectId, group.projectId), inArray(projectFacts.key, group.keys), expired,
        )).returning({ tenantId: projectFacts.tenantId, projectId: projectFacts.projectId, key: projectFacts.key });
        return { result, changed: result.length > 0 };
      });
      removed.push(...rows);
    } catch (error) {
      reportCaughtError(error, { source: 'memory-expiry', operation: 'purge-imported-project-facts', context: { tenantId: group.tenantId, projectId: group.projectId } });
    }
  }
  return removed;
}

export async function purgeExpiredMemories(env: Env, db: Db, tenantId?: number): Promise<{ agentMemory: number; projectFacts: number }> {
  const now = new Date();
  try {
    // The tenant predicate is written INLINE in each statement (rather than hoisted
    // into a variable) so the tenant-scope guard can see it, and so the two modes are
    // visibly distinct: an operator sweep is one tenant, the nightly cron is global.
    const [am, ordinaryFacts, importedFacts] = await Promise.all([
      db
        .delete(agentMemory)
        .where(
          and(
            sql`${agentMemory.expiresAt} IS NOT NULL`,
            sql`${agentMemory.expiresAt} <= ${now}`,
            tenantId != null ? eq(agentMemory.tenantId, tenantId) : undefined,
          ),
        )
        .returning({ id: agentMemory.id })
        .catch(() => [] as Array<{ id: string }>),
      db
        .delete(projectFacts)
        .where(
          and(
            sql`${projectFacts.expiresAt} IS NOT NULL`,
            sql`${projectFacts.expiresAt} <= ${now}`,
            tenantId != null ? eq(projectFacts.tenantId, tenantId) : undefined,
            sql`NOT (${projectedKey})`,
          ),
        )
        .returning({ id: projectFacts.id, tenantId: projectFacts.tenantId, projectId: projectFacts.projectId, key: projectFacts.key })
        .catch(() => [] as Array<{ id: string; tenantId: number; projectId: number; key: string }>),
      purgeExpiredImportedProjectFacts(env, db, now, tenantId).catch((error) => {
        reportCaughtError(error, { source: 'memory-expiry', operation: 'find-expired-imported-project-facts' });
        return [];
      }),
    ]);
    const pf = [...ordinaryFacts, ...importedFacts];
    await retireRelationsOfRemovedFacts(env, db, pf);
    if (tenantId != null && am.length + pf.length > 0) await bumpCacheVersion(env, memoryVersionKey(tenantId));
    return { agentMemory: am.length, projectFacts: pf.length };
  } catch {
    return { agentMemory: 0, projectFacts: 0 };
  }
}
