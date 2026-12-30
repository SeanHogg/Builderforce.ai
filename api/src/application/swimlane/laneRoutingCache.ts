/**
 * The cache entry of a project's lane routing facts: its key, and the one way to drop it. `laneRouting.ts` fills it; every lane,
 * lane-staffing and board writer drops it, so a writer does not depend on the reader.
 */
import type { Env } from '../../env';
import { invalidateCached } from '../../infrastructure/cache/readThroughCache';

/** Carries the tenant, so one tenant's read can never be served another's entry. */
export const laneRoutingKey = (tenantId: number, projectId: number): string => `lane-routing:${tenantId}:${projectId}`;

/** Drop a project's cached routing facts. Call from every lane, lane-staffing and board writer. */
export async function invalidateLaneRouting(env: Env | undefined, tenantId: number, projectId: number): Promise<void> {
  await invalidateCached(env, laneRoutingKey(tenantId, projectId));
}
