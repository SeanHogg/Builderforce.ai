import { reportCaughtError } from '../observability/caughtErrorReporter';
/**
 * tenantTokenAvailability — context-free answer to "does this tenant have token
 * budget left right now, and if not, why". THE single check the autonomous
 * execution cron gates cloud runs on (a tenant that is out of tokens must not
 * keep burning our pool), reusing the EXACT same limit resolver
 * ({@link resolveTokenLimits}) + usage accountant ({@link sumTenantTextTokensDayAndMonth})
 * the request-path gate (`enforceTokenCaps` in llmRoutes) and the consumption
 * meter use — so "out of tokens" here means the same thing the user sees on the
 * meter and the same thing the gateway enforces.
 *
 * Unlike `enforceTokenCaps`, this takes no Hono `Context`: it resolves the
 * tenant's plan snapshot itself (the cached `tenantPlanSnapshot` read) so a cron
 * (which has only `db`) can call it per tenant.
 *
 * THE single source of the "usage-limits exempt ⇒ unlimited" rule for every caller
 * (`domain/tenant/usageLimitsExempt`: the admin-set per-user override, defaulting to
 * superadmin). It is granted from BOTH the acting user (when present) AND the tenant's
 * OWN active membership ({@link tenantHasLimitsExemptMember}), so an account
 * OWNED/operated by an exempt operator is never gated — including on the cron sweeps,
 * which pass no acting user. Every gate (cron manager sweep, autonomous executor, interactive Run-now,
 * gateway) flows through here, so this one function is the only place to change it.
 */
import { and, eq } from 'drizzle-orm';
import { millicentsToCents } from '../../domain/shared/money';
import type { Db } from '../../infrastructure/database/connection';
import type { Env } from '../../env';
import { listTenantProviderKeys } from './tenantProviderKeyService';
import { getMemberSpendAvailability } from '../consumption/memberSpend';
import { tenantMembers, users } from '../../infrastructure/database/schema';
import type { TenantPlan } from '../../domain/shared/types';
import { parsePlan } from '../../domain/tenant/effectivePlan';
import type { PlanLimitRefusalInput, PlanTier } from '@builderforce/spend-contract';
import { effectivePlanOf, loadTenantPlanRow } from '../tenant/tenantPlanSnapshot';
import { resolveTokenLimits } from '../../domain/tenant/PlanLimits';
import { getOrSetCached } from '../../infrastructure/cache/readThroughCache';
import { usageLimitsExemptSql } from '../../infrastructure/database/usageLimitsExemptSql';
import { dailyTokenLimitReached, seatSpendCapReached } from '../credits/creditRefusals';
import { getTenantDayMonthTokens, sumTenantTextTokensDayAndMonth, utcDayStart, utcMonthStart, utcNextDayStart, utcNextMonthStart } from './tokenUsage';

/** The only tenant-pool exhaustion left is the daily burst guard: the monthly
 *  allowance is the AI-credit wallet now (`application/credits`). */
export type TokenExhaustionReason = 'daily_exhausted';

export interface TenantTokenAvailability {
  /** True when the tenant may spend on our pool (the daily burst guard is not hit). */
  hasTokens: boolean;
  /** Why the tenant is blocked, or null when it has budget. */
  reason: TokenExhaustionReason | null;
  /** Resolved daily cap (-1 = unlimited). */
  dailyLimit: number;
  /** Cache-discounted text tokens used so far today. */
  usageToday: number;
  /** The plan the tenant is currently entitled to. */
  effectivePlan: PlanTier;
}

/** The token cap a tenant is held to RIGHT NOW — plan default, the per-tenant
 *  `tenantUsageOverride` and the superadmin bypass, all applied. `-1` = unlimited. */
interface TenantTokenLimits {
  dailyLimit: number;
  effectivePlan: PlanTier;
}

/** Options shared by {@link resolveTenantTokenLimits} and {@link getTenantTokenAvailability}. */
interface TenantTokenLimitOpts {
  actingUserId?: string | null;
  actingLimitsExempt?: boolean;
  /** A caller that ALREADY resolved the tenant's plan snapshot (the gateway holds
   *  it on `access`) passes it here so this skips the tenant-row read — no redundant
   *  query on the hot path. The DECISION still lives here; only the input is reused. */
  planSnapshot?: { effectivePlan: PlanTier; limitsEffectiveFrom?: string | null; tenantUsageOverride: number | null };
}

/**
 * THE limit half of the token gate: the caps {@link getTenantTokenAvailability}
 * enforces, without the usage scan. Every surface that DISPLAYS a token limit
 * (dashboard overview, cost forecast) reads it here so the number shown is the
 * number enforced — the plan table's `tokenDailyLimit` alone ignores the override,
 * credits and the superadmin bypass.
 */
export async function resolveTenantTokenLimits(
  db: Db,
  tenantId: number,
  opts?: TenantTokenLimitOpts,
  env?: Env,
): Promise<TenantTokenLimits> {
  let effectivePlanEnum: TenantPlan;
  let tenantUsageOverride: number | null;
  let limitsEffectiveFrom: string | null;
  if (opts?.planSnapshot) {
    effectivePlanEnum = parsePlan(opts.planSnapshot.effectivePlan);
    tenantUsageOverride = opts.planSnapshot.tenantUsageOverride;
    limitsEffectiveFrom = opts.planSnapshot.limitsEffectiveFrom ?? null;
  } else {
    const row = await loadTenantPlanRow(env, tenantId, db);
    effectivePlanEnum = effectivePlanOf(row);
    tenantUsageOverride = row?.tenantUsageOverride ?? null;
    limitsEffectiveFrom = row?.limitsEffectiveFrom ?? null;
  }
  const effectivePlan: PlanTier = effectivePlanEnum;

  // Resolve the plan/override cap WITHOUT any superadmin lift first. A tenant that is
  // already unlimited by plan (Teams / -1 override) is done here — no superadmin lookup.
  const planLimits = resolveTokenLimits({
    effectivePlan: effectivePlanEnum,
    limitsEffectiveFrom,
    tenantUsageOverride,
    isSuperadmin: false,
  });
  if (planLimits.dailyLimit <= 0) {
    return { ...planLimits, effectivePlan };
  }

  // The tenant IS capped by plan — but a usage-limits-EXEMPT operator (by default, a
  // superadmin) is unlimited everywhere: see {@link resolveUsageLimitsExempt}, THE single
  // place the rule lives. Only consulted for a capped tenant, so unlimited tenants pay nothing.
  if (await resolveUsageLimitsExempt(db, tenantId, opts, env)) {
    const superLimits = resolveTokenLimits({ effectivePlan: effectivePlanEnum, limitsEffectiveFrom, tenantUsageOverride, isSuperadmin: true });
    return { ...superLimits, effectivePlan };
  }
  return { ...planLimits, effectivePlan };
}

/**
 * Resolve a tenant's live token availability. THE single entry every cap path calls
 * (cron sweeps, interactive Run-now, and the LLM gateway's `enforceTokenCaps`), so
 * "out of tokens" and the superadmin bypass are defined exactly once.
 *
 * Unlimited callers short-circuit to `hasTokens: true` without a usage scan: a tenant
 * on a plan with no cap (or a `tenantUsageOverride` of -1), OR a usage-limits-exempt
 * operator ({@link resolveUsageLimitsExempt}: the caller's resolved `actingLimitsExempt`,
 * a fresh read of `actingUserId`, then the tenant's own exempt membership).
 * The exemption lookups run ONLY for an already-capped tenant, so unlimited tenants
 * pay nothing. Pass `env` to serve the (stable) tenant-owner lookup through the
 * read-through cache on hot paths.
 *
 * Best-effort by contract: the caller (cron) treats a throw as "unknown" and skips
 * rather than blocks — see the sweep.
 */
export async function getTenantTokenAvailability(
  db: Db,
  tenantId: number,
  opts?: TenantTokenLimitOpts,
  env?: Env,
): Promise<TenantTokenAvailability> {
  const { dailyLimit, effectivePlan } = await resolveTenantTokenLimits(db, tenantId, opts, env);
  // Unlimited (plan, -1 override or usage-limits exemption) — no usage scan.
  if (dailyLimit <= 0) {
    return { hasTokens: true, reason: null, dailyLimit, usageToday: 0, effectivePlan };
  }

  // With an env this is the per-request cached totals (one shared statement for every cap);
  // without one (a bare-Db caller) it is the direct scan.
  const usage = env
    ? await getTenantDayMonthTokens(env, db, tenantId)
    : await sumTenantTextTokensDayAndMonth(db, tenantId, utcDayStart(), utcMonthStart());

  const reason: TokenExhaustionReason | null = usage.day >= dailyLimit ? 'daily_exhausted' : null;

  return {
    hasTokens: reason === null,
    reason,
    dailyLimit,
    usageToday: usage.day,
    effectivePlan,
  };
}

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
      reportCaughtError(error, { source: "application/llm/tenantTokenAvailability.ts", operation: "resolveUsageLimitsExempt" });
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
    reportCaughtError(error, { source: 'application/llm/tenantTokenAvailability.ts', operation: 'tenantHasLimitsExemptMember', context: { tenantId } });
    return false;
  }
}

/**
 * THE single token gate for the interactive run paths (Run-now, submit execution):
 * returns the plan-limit refusal INPUT (data — the caller answers with
 * `planLimitRefusal(c, …)`, a 402) when the tenant is out of budget, or null to proceed. Shared
 * so "no budget → no run" is defined once for every manual dispatch surface (and
 * matches the autonomous cron's gate + the gateway's spend gate). Fails OPEN on any
 * error — a transient usage-scan failure must not block a human clicking Run.
 *
 * Pass `opts.actingUserId` (the request's `userId`) so an exempt operator is
 * never gated — the interactive surfaces always have one; the cron does not.
 */
export async function checkTenantTokenGate(
  db: Db,
  tenantId: number,
  opts?: { actingUserId?: string | null; actingLimitsExempt?: boolean },
  env?: Env,
): Promise<PlanLimitRefusalInput | null> {
  let availability: TenantTokenAvailability;
  try {
    availability = await getTenantTokenAvailability(db, tenantId, opts, env);
  } catch (error) {
    reportCaughtError(error, { source: 'application/llm/tenantTokenAvailability.ts', operation: 'checkTenantTokenGate.availability', context: { tenantId } });
    return null; // fail open
  }

  // PER-SEAT SPEND, checked here and not only at the gateway.
  //
  // The seat cap was enforced in `enforceTokenCaps` alone, which runs on the first
  // PAID MODEL CALL — so a seat already at its cap could still be DISPATCHED: Run-now
  // spawned a cloud run, the run made one call, took a 429, and terminated cleanly.
  // Cleanly, but after spawning: an execution row, a container, a lane transition and
  // a chat narration all happened for work that could never proceed. Asking the same
  // question BEFORE the spawn turns that into an immediate, explainable refusal.
  //
  // Same evaluator (`getMemberSpendAvailability`), so the pre-block and the gateway
  // block can never disagree about whether a seat has budget. Ordered AFTER the plan
  // check because a tenant out of plan tokens is the broader, cheaper answer, and
  // deliberately fail-open: a spend-scan failure must not block a human clicking Run.
  if (availability.hasTokens && env && opts?.actingUserId) {
    try {
      const spend = await getMemberSpendAvailability(db, env, tenantId, opts.actingUserId, {
        effectivePlan: availability.effectivePlan,
        ...(opts.actingUserId ? { actingUserId: opts.actingUserId } : {}),
        ...(opts.actingLimitsExempt !== undefined ? { actingLimitsExempt: opts.actingLimitsExempt } : {}),
      });
      if (spend.seatControlsEnabled && spend.capMillicents != null && !spend.hasBudget) {
        return seatSpendCapReached(availability.effectivePlan, {
          usedUsdCents: millicentsToCents(spend.spentMillicents),
          limitUsdCents: millicentsToCents(spend.capMillicents),
          resetsAt: utcNextMonthStart().toISOString(),
        });
      }
    } catch (error) {
      // Fail OPEN — never block a human clicking Run because a spend scan hiccuped.
      reportCaughtError(error, { source: 'application/llm/tenantTokenAvailability.ts', operation: 'checkTenantTokenGate' });
    }
  }

  if (availability.hasTokens || !availability.reason) return null;

  return dailyTokenLimitReached(availability.effectivePlan, {
    used: availability.usageToday,
    limit: availability.dailyLimit,
    resetsAt: utcNextDayStart().toISOString(),
  });
}

/**
 * Does this tenant fund its OWN model runs from a connected provider account?
 *
 * THE single predicate for the BYO bypass, extracted because three independent
 * gates had (or needed) the same check and only one of them had it: the Evermind
 * teacher already skipped its budget gate for a BYO tenant, while the autonomous
 * execution sweep and the manager sweep did not — so a workspace paying for its
 * own runs on its own key had its SCHEDULED work silently stop the moment OUR
 * shared pool ran dry, for a budget it was not spending.
 *
 * Cached read-through: the answer changes only when a credential is connected or
 * removed, and the sweeps ask it once per tenant per tick.
 *
 * Degrades to `false` (i.e. keep the budget gate) if the lookup fails. That is the
 * conservative direction: wrongly gating a BYO tenant delays work by one tick,
 * wrongly bypassing spends our pool.
 */
export async function tenantFundsOwnLlmRuns(env: Env | undefined, tenantId: number): Promise<boolean> {
  if (!env) return false;
  try {
    return await getOrSetCached(
      env,
      `byo-funded:${tenantId}`,
      async () => (await listTenantProviderKeys(env, tenantId)).length > 0,
      { kvTtlSeconds: 120 },
    );
  } catch (error) {
    reportCaughtError(error, { source: 'application/llm/tenantTokenAvailability.ts', operation: 'tenantFundsOwnLlmRuns', context: { tenantId } });
    return false;
  }
}

/**
 * The autonomous/scheduled counterpart of {@link checkTenantTokenGate}: may this
 * tenant's background work run right now?
 *
 * Two independent reasons it may: it still has OUR pool budget, or it funds its own
 * runs (`tenantFundsOwnLlmRuns`). Fails OPEN on an error — a usage-scan failure must
 * not freeze a tenant's board, which is the pre-existing contract at both sweep
 * sites and is deliberately preserved here.
 */
export async function tenantMayRunAutonomously(
  db: Db,
  tenantId: number,
  env?: Env,
): Promise<{ allowed: boolean; availability: TenantTokenAvailability | null; byoFunded: boolean }> {
  let availability: TenantTokenAvailability | null;
  try {
    availability = await getTenantTokenAvailability(db, tenantId, undefined, env);
  } catch (error) {
    reportCaughtError(error, { source: 'application/llm/tenantTokenAvailability.ts', operation: 'tenantMayRunAutonomously', context: { tenantId } });
    return { allowed: true, availability: null, byoFunded: false }; // fail open
  }
  if (availability.hasTokens) return { allowed: true, availability, byoFunded: false };
  // Out of OUR budget — but a tenant on their own key is not spending it.
  const byoFunded = await tenantFundsOwnLlmRuns(env, tenantId);
  return { allowed: byoFunded, availability, byoFunded };
}
