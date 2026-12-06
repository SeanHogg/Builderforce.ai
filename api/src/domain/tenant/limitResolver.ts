import type { TenantPlan } from '../shared/types';
import type { PlanLimits } from './planLimitTable';
import { resolveTenantLimits } from './tenantLimits';

/**
 * ONE table-driven resolver for "what is this tenant's limit right now".
 *
 * Before this, nine `resolveXMonthly` functions each repeated
 * `if (override === -1 || isSuperadmin) return -1; return <plan table>.x` and three
 * more spelled the override/explicit/default rule out by hand. A new meter is now a
 * {@link PlanLimits} key, not a new function.
 */

/** The {@link PlanLimits} keys whose value is a number (a count, bytes, tokens or seconds). */
export type NumericLimitKey = {
  [K in keyof PlanLimits]: PlanLimits[K] extends number ? K : never;
}[keyof PlanLimits];

/** What a resolver needs to know about the tenant. */
export interface TenantLimitInput {
  effectivePlan: TenantPlan;
  /**
   * `tenants.limits_effective_from`: until this instant a paid subscriber keeps its
   * pre-change limits (see `resolveTenantLimits`). Omitted/null = the current table.
   */
  limitsEffectiveFrom?: Date | string | null;
  /**
   * The superadmin's per-tenant usage grant (`tenants.token_daily_limit_override`).
   * `-1` lifts EVERY plan limit; null leaves the plan defaults in force. A non-negative
   * value only governs the daily token budget (see `resolveTokenLimits`), so it never
   * lifts another meter (different axis).
   */
  tenantUsageOverride: number | null;
  isSuperadmin?: boolean;
}

export interface ResolveLimitOptions {
  /**
   * Whether a superadmin principal lifts this limit. True for every metered allowance.
   * False where the superadmin is lifted by a shared policy elsewhere (the concurrent
   * run ceiling, via `application/shared/monthlyTenantCap`).
   */
  superadminUnlimited?: boolean;
}

/** `-1` is the unlimited sentinel everywhere a limit is stored. */
export const UNLIMITED = -1;

/**
 * True when the tenant's usage override grants unlimited use (`-1`). The ONE place the
 * sentinel is compared, for the resolvers here and for gates that exempt such a tenant.
 */
export function hasUnlimitedUsageOverride(input: Pick<TenantLimitInput, 'tenantUsageOverride'>): boolean {
  return input.tenantUsageOverride === UNLIMITED;
}

/**
 * Resolve one numeric plan limit for a tenant: unlimited when the tenant's usage
 * override is `-1` (or the caller is a superadmin), otherwise the plan's value.
 */
export function resolveLimit(
  key: NumericLimitKey,
  input: TenantLimitInput,
  options: ResolveLimitOptions = {},
): number {
  const { superadminUnlimited = true } = options;
  if (hasUnlimitedUsageOverride(input) || (superadminUnlimited && input.isSuperadmin)) return UNLIMITED;
  return resolveTenantLimits(input)[key];
}

/**
 * Resolve a PER-SEAT numeric plan limit for a tenant: the plan's per-seat value times the
 * tenant's seats (at least one), unlimited under the same rules as {@link resolveLimit}.
 * A plan whose per-seat value is itself `-1` stays unlimited.
 */
export function resolvePerSeatLimit(
  key: NumericLimitKey,
  input: TenantLimitInput & { seats: number },
  options: ResolveLimitOptions = {},
): number {
  const perSeat = resolveLimit(key, input, options);
  if (perSeat === UNLIMITED) return UNLIMITED;
  return perSeat * Math.max(1, Math.floor(input.seats));
}

/**
 * The three-state override convention shared by every per-tenant cap column:
 *   • override === -1  → -1 (unlimited; the caller skips the gate)
 *   • override >= 0    → that explicit value
 *   • otherwise        → the fallback (the plan or global default)
 */
export function resolveOverriddenLimit(override: number | null | undefined, fallback: number): number {
  if (override === UNLIMITED) return UNLIMITED;
  if (override != null && override >= 0) return override;
  return fallback;
}
