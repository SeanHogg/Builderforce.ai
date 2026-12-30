/**
 * Is this tenant (or the person acting in it) exempt from plan usage limits? The rule every cap and
 * meter asks: the token gate, member spend, storage, credits and the monthly caps. It reads only the
 * exemption flag and the membership, so any of them may import it.
 */
import { and, eq } from 'drizzle-orm';
import type { Db } from '../../infrastructure/database/connection';
import type { Env } from '../../env';
import { tenantMembers, users } from '../../infrastructure/database/schema';
import { getOrSetCached } from '../../infrastructure/cache/readThroughCache';
import { usageLimitsExemptSql } from '../../infrastructure/database/usageLimitsExemptSql';
import { reportCaughtError } from '../observability/caughtErrorReporter';

/**
 * THE "usage-limits exempt ⇒ unlimited" rule (default: superadmin ⇒ unlimited). The
 * verdict per user is `domain/tenant/usageLimitsExempt` — `users.usage_limits_exempt ??
 * users.is_superadmin` — so the platform admin can exempt any account, or ENFORCE plan
 * limits on a superadmin (to test the Free experience). Resolved from THREE sources so
 * the bypass holds on every path:
 *   (a) `actingLimitsExempt === true` — a verdict the caller already resolved (the
 *       gateway hands us `access.limitsExempt`), so we skip a query;
 *   (b) `actingUserId` → a FRESH read of that user's exemption — the interactive
 *       principal, which covers an exempt operator in a tenant they are not a member of.
 *       Read even when the caller passed `actingLimitsExempt: false`: that false can come
 *       from a cached membership (up to a minute old, longer as last-known-good through an
 *       outage), and trusting it is how a superadmin met the Free-plan wall;
 *   (c) the tenant's OWN active exempt membership — so an account owned by an exempt
 *       operator is never frozen even on cron sweeps, which have no acting user.
 *
 * Exported because it is the SINGLE definition: the enforcement gates and the
 * consumption METER all call it, so any surface that answers "is this tenant capped?"
 * comes through here rather than re-deriving it. (c) is cached 5 min. Call this only for
 * a plan-capped tenant so unlimited tenants pay nothing.
 */
export async function resolveUsageLimitsExempt(
  db: Db,
  tenantId: number,
  opts?: { actingUserId?: string | null; actingLimitsExempt?: boolean },
  env?: Env,
): Promise<boolean> {
  if (opts?.actingLimitsExempt === true) return true;
  if (opts?.actingUserId) {
    try {
      const [u] = await db
        .select({ exempt: usageLimitsExemptSql() })
        .from(users)
        .where(eq(users.id, opts.actingUserId))
        .limit(1);
      if (u?.exempt === true) return true;
    } catch (error) {
      /* fall through to the tenant-membership check */
      reportCaughtError(error, { source: "application/llm/usageLimitsExemption.ts", operation: "resolveUsageLimitsExempt" });
    }
  }
  return tenantHasLimitsExemptMember(db, tenantId, env);
}

/** The ONE spelling of the tenant exempt-member cache key — read and invalidated through this.
 *  (Was `tenant:superadmin-member:*`; renamed when the verdict became the exemption, so a
 *  pre-change cached value is never reused.) */
export const tenantLimitsExemptMemberCacheKey = (tenantId: number): string => `tenant:limits-exempt-member:${tenantId}`;

/**
 * Does this tenant have an ACTIVE member who is exempt from plan usage limits
 * (`usageLimitsExemptSql` — by default, a platform superadmin)? An account
 * OWNED/operated by an exempt operator is unlimited everywhere, so this grants the cron
 * sweeps — which have no acting user — the SAME bypass the interactive paths grant via
 * `actingUserId`. Single indexed join on `tenant_members(tenant_id)` → `users`; only
 * ever called for an already-capped tenant.
 *
 * The result is tenant-stable, so pass `env` to serve it through the read-through
 * cache (5-min TTL; the admin exemption toggle invalidates it). Callers without `env`
 * (unit tests) get the raw query. Best-effort: false on any error so a lookup
 * failure falls back to the normal plan gate rather than accidentally granting bypass.
 */
export async function tenantHasLimitsExemptMember(db: Db, tenantId: number, env?: Env): Promise<boolean> {
  // The loader THROWS on a DB error so the read-through cache stores nothing: caching the
  // fail-safe `false` for 5 minutes would turn an outage into a wrong verdict that outlives it.
  const compute = async (): Promise<boolean> => {
    const [row] = await db
      .select({ userId: tenantMembers.userId })
      .from(tenantMembers)
      .innerJoin(users, eq(users.id, tenantMembers.userId))
      .where(and(
        eq(tenantMembers.tenantId, tenantId),
        eq(tenantMembers.isActive, true),
        eq(usageLimitsExemptSql(), true),
      ))
      .limit(1);
    return !!row;
  };
  try {
    return env
      ? await getOrSetCached(env, tenantLimitsExemptMemberCacheKey(tenantId), compute, { kvTtlSeconds: 300 })
      : await compute();
  } catch (error) {
    // Handled (false); the reporter skips a database outage.
    reportCaughtError(error, { source: 'application/llm/usageLimitsExemption.ts', operation: 'tenantHasLimitsExemptMember', context: { tenantId } });
    return false;
  }
}
