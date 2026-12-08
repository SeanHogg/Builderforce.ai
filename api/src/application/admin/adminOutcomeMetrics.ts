import type { Env } from '../../env';
import type { Db } from '../../infrastructure/database/connection';
import { getOrSetCached } from '../../infrastructure/cache/readThroughCache';
import { getOutcomeValueRollup, type OutcomeValueFilters } from './outcomeValueRollup';

/**
 * Read-through cached: five cohort queries over every session in the window, on a
 * panel that re-polls on every filter change. Value rollups move on the scale of
 * hours, not seconds, so a minute of staleness costs nothing and a superadmin
 * flipping between workspaces stops re-running the whole sweep.
 */
export function cachedOutcomeValueRollup(env: Env, db: Db, filters: OutcomeValueFilters) {
  const { days, tenantId, projectId } = filters;
  return getOrSetCached(
    env,
    `admin:outcome-metrics:${days}:${tenantId ?? 'all'}:${projectId ?? 'all'}`,
    () => getOutcomeValueRollup(db, filters),
    { kvTtlSeconds: 60 },
  );
}
