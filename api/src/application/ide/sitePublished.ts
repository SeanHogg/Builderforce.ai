/**
 * IS THIS PROJECT PUBLISHED? — the cached answer.
 *
 * Published means the project has a `project_sites` row owned by the asking tenant, with
 * `status = 'active'` and a `published_at`. A row reserved by a canvas → app conversion
 * has no `published_at` yet, so a reserved address is NOT a published project.
 *
 * Live container preview asks this on EVERY proxied request (each asset, each HMR
 * frame), so the answer is served through the canonical read-through cache and every
 * writer that can change it (publish, release restore, project delete) drops the key
 * through {@link invalidateProjectPublished}. The TTL is short so a writer that is
 * missed (another isolate's L1) is wrong for seconds, not minutes.
 */
import type { Env } from '../../env';
import type { Db } from '../../infrastructure/database/connection';
import { getOrSetCached, invalidateCached, type CacheEnv } from '../../infrastructure/cache/readThroughCache';
import { invalidateCachedAfterDelete } from '../../infrastructure/cache/invalidateAfterDelete';
import { publishedSiteRecord } from './siteHosting';

/** KV's own floor; anything shorter is clamped to it (see `KV_MIN_TTL_SECONDS`). */
const PUBLISHED_KV_TTL_SECONDS = 60;
const PUBLISHED_L1_TTL_MS = 30_000;

/** The ONE spelling of the key, shared by the reader and every invalidating writer. */
export function projectPublishedCacheKey(projectId: number, tenantId: number): string {
  return `site:published:p${projectId}:t${tenantId}`;
}

/** The published predicate over a site row: active, and actually published. */
export function isPublishedSite(site: { status: string; publishedAt: Date | string | null } | null): boolean {
  return site != null && site.status === 'active' && site.publishedAt != null;
}

/** Whether `projectId` is published by `tenantId` — a site row of another tenant reads as unpublished. */
export async function projectPublished(env: CacheEnv, db: Db, tenantId: number, projectId: number): Promise<boolean> {
  return getOrSetCached<boolean>(
    env,
    projectPublishedCacheKey(projectId, tenantId),
    async () => isPublishedSite(await publishedSiteRecord(db, tenantId, projectId)),
    { kvTtlSeconds: PUBLISHED_KV_TTL_SECONDS, l1TtlMs: PUBLISHED_L1_TTL_MS },
  );
}

/** Drop the cached answer — call after any write that can change a site's status or `published_at`. */
export async function invalidateProjectPublished(env: Env, projectId: number, tenantId: number): Promise<void> {
  await invalidateCached(env, projectPublishedCacheKey(projectId, tenantId));
}

/**
 * Drop the cached answer once the project's site is GONE (the project was deleted), then drop it
 * again `LATE_WRITE_RECHECK_MS` later in the background ({@link invalidateCachedAfterDelete}): a preview read that loaded before the
 * delete committed can write "published" back just after the first drop, and would otherwise be
 * served for the whole TTL. The same double delete `dropCachedTokenVerdicts` does for a revoked token.
 */
export async function invalidateProjectPublishedAfterDelete(env: CacheEnv, projectId: number, tenantId: number): Promise<void> {
  await invalidateCachedAfterDelete(env, projectPublishedCacheKey(projectId, tenantId));
}
