import { eq } from 'drizzle-orm';
import type { Env } from '../../env';
import { buildDatabase, type Db } from '../database/connection';
import { users } from '../database/schema';
import { usageLimitsExemptSql } from '../database/usageLimitsExemptSql';
import { getOrSetCached, invalidateCached } from '../cache/readThroughCache';
import { invalidateCachedStrictAfterRevoke } from '../cache/invalidateAfterDelete';
import { isMachineSubject } from './machineSubject';

/**
 * Resolve whether a caller is a platform superadmin — the single source of truth
 * for the superadmin dimension of every entitlement gate.
 *
 * Reads the DB flag (`users.isSuperadmin`), NOT a JWT claim: the tenant-scoped
 * workspace JWT the web app carries doesn't propagate `sa`, and DB truth also can't
 * be a stale token. Cached read-through (L1 + KV) because the flag changes ~never;
 * a demotion propagates within {@link SUPERADMIN_FLAG_TTL_SECONDS} (60 s — this
 * also gates every `/api/admin/*` request via `superAdminMiddleware`, so the
 * window is kept at the KV floor), or immediately through
 * {@link invalidateSuperadminFlag}. Machine/service subs (`agentHost:*` —
 * see {@link isMachineSubject}) have no `users` row and are never
 * superadmin, so they skip the lookup entirely.
 */
/** KV TTL of the cached flag — the KV minimum, so a demotion bites within a minute. */
export const SUPERADMIN_FLAG_TTL_SECONDS = 60;
/** L1 shorter than KV so an isolate copy never outlives the KV window. */
const SUPERADMIN_FLAG_L1_TTL_MS = 15_000;
/** The cache windows of every read of a user's superadmin standing: the flag and the admin-issuer verdict. */
const STANDING_CACHE = { kvTtlSeconds: SUPERADMIN_FLAG_TTL_SECONDS, l1TtlMs: SUPERADMIN_FLAG_L1_TTL_MS };

/** The ONE spelling of the cache key — read and invalidated through this. */
export const superadminFlagCacheKey = (userId: string): string => `superadmin:${userId}`;

/**
 * The ONE spelling of the gateway's admin-issuer verdict key (`resolveAdminIssuer`): does this
 * user still vouch, as a live and unsuspended superadmin, for the admin-console keys they minted?
 * Owned here, beside the flag it derives from, so every writer of that standing — the flag, the
 * suspension, the usage-limit override — drops it without reaching into the gateway.
 */
export const adminIssuerCacheKey = (userId: string): string => `gateway:admin-issuer:${userId}`;

export async function resolveIsSuperadmin(env: Env, userId: string | undefined | null): Promise<boolean> {
  if (!userId || isMachineSubject(userId)) return false;
  return getOrSetCached(
    env,
    superadminFlagCacheKey(userId),
    async () => {
      const db = buildDatabase(env);
      const [row] = await db
        .select({ isSuperadmin: users.isSuperadmin, isSuspended: users.isSuspended })
        .from(users)
        .where(eq(users.id, userId))
        .limit(1);
      // A suspended superadmin holds no platform authority until re-activated.
      return row?.isSuperadmin === true && row.isSuspended !== true;
    },
    STANDING_CACHE,
  );
}

/**
 * The live standing behind an admin-console key (the gateway's `resolveAdminIssuer`): `null` unless `userId` is an
 * existing, unsuspended platform superadmin; otherwise only their usage-limit verdict (`usageLimitsExemptSql`), never an
 * authority signal. Read off the same row as the flag, cached in the flag's window under {@link adminIssuerCacheKey}, and
 * dropped by every writer of that standing ({@link invalidateSuperadminFlag}, {@link revokeSuperadminStanding}).
 */
export async function resolveAdminIssuerStanding(env: Env, db: Db, userId: string): Promise<{ limitsExempt: boolean } | null> {
  const verdict = await getOrSetCached<{ limitsExempt: boolean } | { none: true }>(env, adminIssuerCacheKey(userId), async () => {
    const [row] = await db
      .select({ isSuperadmin: users.isSuperadmin, isSuspended: users.isSuspended, limitsExempt: usageLimitsExemptSql() })
      .from(users)
      .where(eq(users.id, userId))
      .limit(1);
    return row?.isSuperadmin === true && row.isSuspended !== true ? { limitsExempt: row.limitsExempt === true } : { none: true };
  }, STANDING_CACHE);
  return 'none' in verdict ? null : { limitsExempt: verdict.limitsExempt === true };
}

/**
 * Drop a user's cached superadmin flag. Call from ANY write to `users.is_superadmin`
 * (grant or revoke) so the change bites on the next request instead of after the TTL.
 * Today the flag is only ever set by migration/SQL (see migrations/0002), so there
 * is no in-app writer yet — this is the hook such a writer must call.
 */
export async function invalidateSuperadminFlag(env: Env, userId: string): Promise<void> {
  // The admin-issuer verdict is read off the same flag: a demotion must stop the admin's keys too.
  await Promise.all([
    invalidateCached(env, superadminFlagCacheKey(userId)),
    invalidateCached(env, adminIssuerCacheKey(userId)),
  ]);
}

/**
 * A suspension takes the user's superadmin standing away: drop the flag and the admin-issuer verdict
 * STRICTLY (a failed delete throws) with the late-write recheck, so neither the admin surfaces nor the
 * admin-console keys the user minted keep working off a cached "yes".
 */
export async function revokeSuperadminStanding(env: Env, userId: string): Promise<void> {
  await Promise.all([
    invalidateCachedStrictAfterRevoke(env, superadminFlagCacheKey(userId)),
    invalidateCachedStrictAfterRevoke(env, adminIssuerCacheKey(userId)),
  ]);
}
