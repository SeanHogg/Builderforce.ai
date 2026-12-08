import { eq } from 'drizzle-orm';
import type { Env } from '../../env';
import { buildDatabase } from '../database/connection';
import { users } from '../database/schema';
import { usageLimitsExemptSql } from '../database/usageLimitsExemptSql';
import { getOrSetCached, invalidateCached } from '../cache/readThroughCache';
import { isMachineSubject } from './machineSubject';

/**
 * Resolve whether a user is exempt from plan USAGE LIMITS (and their upgrade walls) —
 * `domain/tenant/usageLimitsExempt`, read as {@link usageLimitsExemptSql} from the DB.
 * The limit-dimension twin of `resolveIsSuperadmin` (which stays the AUTHORITY flag):
 * same cache regime (60 s KV, 15 s L1), dropped immediately by
 * {@link invalidateUsageLimitsExemptFlag} when the admin changes the setting. Machine /
 * service subjects have no `users` row and are never exempt.
 */
const USAGE_LIMITS_EXEMPT_TTL_SECONDS = 60;
const USAGE_LIMITS_EXEMPT_L1_TTL_MS = 15_000;

/** The ONE spelling of the cache key — read and invalidated through this. */
export const usageLimitsExemptFlagCacheKey = (userId: string): string => `usage-limits-exempt:${userId}`;

export async function resolveUsageLimitsExemptFlag(env: Env, userId: string | undefined | null): Promise<boolean> {
  if (!userId || isMachineSubject(userId)) return false;
  return getOrSetCached(
    env,
    usageLimitsExemptFlagCacheKey(userId),
    async () => {
      const [row] = await buildDatabase(env)
        .select({ exempt: usageLimitsExemptSql() })
        .from(users)
        .where(eq(users.id, userId))
        .limit(1);
      return row?.exempt === true;
    },
    { kvTtlSeconds: USAGE_LIMITS_EXEMPT_TTL_SECONDS, l1TtlMs: USAGE_LIMITS_EXEMPT_L1_TTL_MS },
  );
}

/** Drop a user's cached exemption. Call from ANY write to `users.usage_limits_exempt` or
 *  `users.is_superadmin` (the default the override falls back to). */
export async function invalidateUsageLimitsExemptFlag(env: Env, userId: string): Promise<void> {
  await invalidateCached(env, usageLimitsExemptFlagCacheKey(userId));
}
