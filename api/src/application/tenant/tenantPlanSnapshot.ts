/**
 * Tenant plan snapshot — the ONE cached read of a tenant's plan, billing,
 * superadmin-override and card-validation columns, and the one place those
 * columns become an effective plan.
 *
 * Before this module the same `SELECT plan, billingStatus, trialEndsAt … FROM
 * tenants WHERE id = ?` was written out ten times (the gateway's resolver, the
 * rate limiter, the plan-limits guard, the token-availability check, the monthly
 * cap, the team-spend overview, the architect runner, two dashboards) and every
 * one of them hit the database on every request. A tenant's plan changes a
 * handful of times in its life; it was being re-read thousands of times an hour.
 *
 * Served through the canonical read-through cache (L1 in-isolate + KV) and
 * invalidated by every writer of these columns — see `tenantPlanCache`. The raw
 * row is what is cached; the effective plan is recomputed on each read because
 * it depends on the clock (a trial expires without a write).
 */

import { eq } from 'drizzle-orm';
import type { Env } from '../../env';
import { buildDatabase, type Db } from '../../infrastructure/database/connection';
import { tenants } from '../../infrastructure/database/schema';
import { OUTAGE_STALE_TTL_SECONDS, getOrSetCached } from '../../infrastructure/cache/readThroughCache';
import { TenantBillingStatus, TenantPlan } from '../../domain/shared/types';
import type { PlanTier } from '@builderforce/spend-contract';
import { parsePlan, resolveEffectivePlan, type EffectivePlan } from '../../domain/tenant/effectivePlan';
import { effectiveLimitsFrom, resolveTenantLimits, type LimitsStampFields, type TenantLimitsInput } from '../../domain/tenant/tenantLimits';
import type { PlanLimits } from '../../domain/tenant/planLimitTable';
import { isCardValidated, type CardValidationStatus } from './cardValidationService';
import { tenantPlanCacheKey } from './tenantPlanCache';

/** The cached row. Dates are ISO strings because the row round-trips through KV as JSON. */
interface TenantPlanRow {
  id: number;
  plan: string | null;
  billingStatus: string | null;
  trialEndsAt: string | null;
  tenantUsageOverride: number | null;
  limitsEffectiveFrom: string | null;
  premiumOverride: boolean | null;
  cardValidatedAt: string | null;
  cardValidationStatus: string | null;
  memberDefaultSpendCapMillicents: number | null;
}

export interface TenantPlanSnapshot {
  plan: PlanTier;
  billingStatus: 'none' | 'pending' | 'active' | 'trialing' | 'past_due' | 'cancelled';
  effectivePlan: EffectivePlan;
  /**
   * Superadmin override for the plan-level daily token cap.
   *   null → use plan default
   *   -1   → unlimited (skip the gate)
   *   >= 0 → use this value
   */
  tenantUsageOverride: number | null;
  /** When the current plan-limit table starts applying (ISO); null = now. Feed to `resolveTenantLimits`. */
  limitsEffectiveFrom: string | null;
  /** Superadmin grant of premium routing — when true the LLM proxy uses the
   *  premium model pool (top PREMIUM-tier models) and the extended per-vendor
   *  timeout regardless of plan/billingStatus. Comped / beta access. */
  premiumOverride: boolean;
  /**
   * The tenant has a card that passed the explicit validation flow (SetupIntent /
   * zero-amount auth — migration 0342). Combined with a PAID plan this unlocks
   * PREMIUM model selection: any paid OpenRouter model, billed at OpenRouter cost
   * plus a flat per-request surcharge. See `evaluatePremiumModelAccess`.
   */
  cardValidated: boolean;
  /** Where the card-validation flow currently stands (drives the unlock CTA). */
  cardValidationStatus: CardValidationStatus;
}

/** Safety net only — every writer invalidates explicitly (see `tenantPlanCache`). */
const KV_TTL_SECONDS = 60 * 60;

const toIso = (value: Date | string | null | undefined): string | null =>
  value == null ? null : value instanceof Date ? value.toISOString() : value;

/**
 * The tenant's plan row, cached. `null` when the tenant does not exist. Pass `db`
 * when the caller already holds a handle (a cold miss reuses it); pass `env` so
 * the read is served through KV — without it the read is a plain query.
 */
export async function loadTenantPlanRow(env: Env | undefined, tenantId: number, db?: Db): Promise<TenantPlanRow | null> {
  return getOrSetCached(env, tenantPlanCacheKey(tenantId), async () => {
    const handle = db ?? (env ? buildDatabase(env) : null);
    if (!handle) throw new Error('loadTenantPlanRow needs a worker env or a database handle');
    const [row] = await handle
      .select({
        id: tenants.id,
        plan: tenants.plan,
        billingStatus: tenants.billingStatus,
        trialEndsAt: tenants.trialEndsAt,
        tenantUsageOverride: tenants.tenantUsageOverride,
        limitsEffectiveFrom: tenants.limitsEffectiveFrom,
        planChangeNotifiedAt: tenants.planChangeNotifiedAt,
        createdAt: tenants.createdAt,
        premiumOverride: tenants.premiumOverride,
        cardValidatedAt: tenants.cardValidatedAt,
        cardValidationStatus: tenants.cardValidationStatus,
        memberDefaultSpendCapMillicents: tenants.memberDefaultSpendCapMillicents,
      })
      .from(tenants)
      .where(eq(tenants.id, tenantId))
      .limit(1);
    if (!row) return null;
    const { planChangeNotifiedAt, createdAt, ...rest } = row;
    return {
      ...rest,
      trialEndsAt: toIso(row.trialEndsAt),
      // The cached stamp already folds in the pre-cutover default (`effectiveLimitsFrom`), so every reader of the row agrees.
      limitsEffectiveFrom: toIso(effectiveLimitsFrom({ limitsEffectiveFrom: row.limitsEffectiveFrom, planChangeNotifiedAt, createdAt }) as Date | string | null),
      cardValidatedAt: toIso(row.cardValidatedAt),
    };
  }, { kvTtlSeconds: KV_TTL_SECONDS, staleOnUnavailableSeconds: OUTAGE_STALE_TTL_SECONDS });
}

/**
 * The single shared resolver applied to a (possibly missing) row: 'active'
 * (paid) OR an unexpired trial → the tenant's plan; everything else → free.
 * A missing tenant is free. Never re-derive this inline.
 */
export function effectivePlanOf(
  row: { plan?: string | null; billingStatus?: string | null; trialEndsAt?: string | Date | null } | null,
  now = new Date(),
): TenantPlan {
  if (!row) return TenantPlan.FREE;
  return resolveEffectivePlan(
    {
      plan: parsePlan(row.plan),
      billingStatus: (row.billingStatus as TenantBillingStatus) ?? TenantBillingStatus.NONE,
      trialEndsAt: row.trialEndsAt ? new Date(row.trialEndsAt) : null,
    },
    now,
  );
}

/** Pure projection of a cached row onto the snapshot the gateway and gates consume. */
export function toTenantPlanSnapshot(row: TenantPlanRow, now = new Date()): TenantPlanSnapshot {
  const cardValidationStatus = (row.cardValidationStatus ?? 'none') as CardValidationStatus;
  return {
    plan: (row.plan ?? 'free') as TenantPlanSnapshot['plan'],
    billingStatus: (row.billingStatus ?? 'none') as TenantPlanSnapshot['billingStatus'],
    effectivePlan: effectivePlanOf(row, now) as EffectivePlan,
    tenantUsageOverride: row.tenantUsageOverride ?? null,
    limitsEffectiveFrom: row.limitsEffectiveFrom ?? null,
    premiumOverride: row.premiumOverride === true,
    // A card counts as validated only when the flow COMPLETED (status + stamp) —
    // the same rule `isCardValidated` applies, kept in lockstep via one predicate.
    cardValidated: isCardValidated(
      { status: cardValidationStatus, validatedAt: row.cardValidatedAt ? new Date(row.cardValidatedAt) : null },
      now.getTime(),
    ),
    cardValidationStatus,
  };
}

/**
 * Resolve a tenant id to its plan/billing snapshot and derive the effective plan
 * (downgrades to 'free' when billing isn't active). Shared by every API-key-style
 * auth path on the gateway, the feature gate, and every application use case
 * that prices work by plan. Throws when the tenant does not exist.
 */
export async function resolveTenantPlan(env: Env | undefined, tenantId: number, db?: Db): Promise<TenantPlanSnapshot> {
  const row = await loadTenantPlanRow(env, tenantId, db);
  if (!row) throw new Error('Tenant not found');
  return toTenantPlanSnapshot(row);
}

/** What {@link resolveTenantLimits} needs from a (possibly missing) cached row: the effective plan and the grandfathering stamp. */
export function limitsInputOf(
  row: ({ plan?: string | null; billingStatus?: string | null; trialEndsAt?: string | Date | null } & LimitsStampFields) | null,
  now = new Date(),
): TenantLimitsInput {
  return { effectivePlan: effectivePlanOf(row, now), limitsEffectiveFrom: effectiveLimitsFrom(row) };
}

/** The cached read of {@link limitsInputOf}: effective plan + stamp, for gates that resolve several limits. */
export async function resolveTenantLimitsInput(env: Env | undefined, tenantId: number, db?: Db): Promise<TenantLimitsInput> {
  return limitsInputOf(await loadTenantPlanRow(env, tenantId, db));
}

/** The limit table in force for a tenant right now (legacy until `limits_effective_from`, then current). */
export async function resolveTenantPlanLimits(env: Env | undefined, tenantId: number, db?: Db): Promise<PlanLimits> {
  return resolveTenantLimits(await resolveTenantLimitsInput(env, tenantId, db));
}

/** The effective plan alone (FREE for a missing tenant) — for gates that need nothing else. */
export async function resolveTenantEffectivePlan(env: Env | undefined, tenantId: number, db?: Db): Promise<TenantPlan> {
  return effectivePlanOf(await loadTenantPlanRow(env, tenantId, db));
}
