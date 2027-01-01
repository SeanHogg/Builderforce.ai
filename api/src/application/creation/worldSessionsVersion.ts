/**
 * The version token of a workspace's cached World session lists (`worldSessions.ts`). One token for the whole workspace: an area
 * written by one person is ground everybody else finds taken. Its own module, so the member store can bump it without importing
 * the use case that reads members.
 */
import { bumpCacheVersionSafe, type CacheEnv } from '../../infrastructure/cache/readThroughCache';

export const worldSessionsVersionKey = (tenantId: number): string => `world-sessions-version:tenant:${tenantId}`;

/** Orphan every cached World session list of the workspace. Never throws: a failed bump is reported, and the lists' TTL bounds it. */
export function worldSessionsChanged(env: CacheEnv, tenantId: number): Promise<void> {
  return bumpCacheVersionSafe(env, worldSessionsVersionKey(tenantId), 'worldSessionsChanged', { tenantId });
}
