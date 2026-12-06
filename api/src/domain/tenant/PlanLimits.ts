import type { TenantPlan } from '../shared/types';
import { getLimits } from './planLimitTable';
import {
  hasUnlimitedUsageOverride,
  resolveLimit,
  resolveOverriddenLimit,
  UNLIMITED,
  type NumericLimitKey,
  type TenantLimitInput,
} from './limitResolver';

/**
 * The public face of plan limits. The data lives in `planLimitTable.ts`, the guest
 * allowances in `guestLimits.ts` and the generic resolver in `limitResolver.ts`; this
 * module keeps the plan-limit checks and the NAMED per-meter resolvers (each one line
 * over `resolveLimit`) that gates and the consumption meter call.
 */
export { PLAN_LIMITS, getLimits, type PlanLimits } from './planLimitTable';
export {
  GUEST_CHAT_LIMITS,
  GUEST_RESEARCH_LIMITS,
  GUEST_EXPORT_LIMITS,
  GUEST_ROOM_LIMITS,
} from './guestLimits';

/** Returns true if adding one more agentHost is within plan limits. */
export function canAddAgentHost(plan: TenantPlan, currentAgentHostCount: number): boolean {
  const { maxAgentHosts } = getLimits(plan);
  return maxAgentHosts === -1 || currentAgentHostCount < maxAgentHosts;
}

/** Returns true if adding one more seat is within plan limits. */
export function canAddSeat(plan: TenantPlan, currentSeatCount: number): boolean {
  const { maxSeats } = getLimits(plan);
  return maxSeats === -1 || currentSeatCount < maxSeats;
}

/** Returns true if adding one more project is within plan limits. */
export function canAddProject(plan: TenantPlan, currentProjectCount: number): boolean {
  const { maxProjects } = getLimits(plan);
  return maxProjects === -1 || currentProjectCount < maxProjects;
}

/**
 * Resolve a tenant's effective text-token limits (daily + monthly) from its
 * superadmin override + plan defaults. THE single resolver — the gateway gate
 * (llmRoutes) and the consumption meter (consumptionRoutes) both call this, so
 * the cap shown equals the cap enforced. `-1` = unlimited (gate skipped).
 *
 * The override is a *daily* grant (`tenantUsageOverride`); we deliberately
 * let it govern monthly too so the two never contradict:
 *   • override === -1 (or superadmin) → both unlimited.
 *   • override >= 0  → that explicit daily value, and monthly unlimited (an
 *     explicit per-tenant grant must not be undercut by the plan's monthly cap).
 *   • override null  → plan defaults for both (free monthly = the 50K meter cap;
 *     teams monthly = -1 unlimited).
 */
export interface ResolvedTokenLimits {
  /** Daily cap; -1 = unlimited. */
  dailyLimit: number;
  /** Monthly cap; -1 = unlimited. */
  monthlyLimit: number;
}

export function resolveTokenLimits(input: TenantLimitInput & {
  /**
   * Unspent AI-token credits the tenant holds — earned points redeemed through
   * `application/points/redeemPoints.ts`, held as `ai_credits` ledger rows.
   *
   * Added to BOTH caps, and that pair is the whole correctness argument. Lifting
   * only the monthly cap would leave a FREE tenant blocked by the 10K daily burst
   * guard with credits they cannot reach; lifting only the daily cap would let the
   * same credit be spent again every day. Lifting both bounds the total at
   * `monthly + credits`, so the credits a month actually consumed is
   * `max(0, monthUsage - monthly)` — which is exactly what the month-end reconcile
   * debits, and why the balance depletes instead of renewing.
   *
   * An UNLIMITED cap (-1) is left alone: adding to it would turn "no ceiling" into
   * a finite number, which is the one way this input could take capacity AWAY.
   */
  bonusTokens?: number;
}): ResolvedTokenLimits {
  if (hasUnlimitedUsageOverride(input) || input.isSuperadmin) {
    return { dailyLimit: UNLIMITED, monthlyLimit: UNLIMITED };
  }
  const bonus = Math.max(0, Math.floor(input.bonusTokens ?? 0));
  const lift = (limit: number) => (limit > 0 ? limit + bonus : limit);

  const override = input.tenantUsageOverride;
  if (override !== null && override >= 0) {
    return { dailyLimit: lift(override), monthlyLimit: UNLIMITED };
  }
  return {
    dailyLimit: lift(resolveLimit('tokenDailyLimit', input)),
    monthlyLimit: lift(resolveLimit('tokenMonthlyLimit', input)),
  };
}

/** Everything below is {@link resolveLimit} for one {@link NumericLimitKey}. A positive
 *  token override never lifts these (different axis); only `-1` or a superadmin does. */
const monthlyResolver = (key: NumericLimitKey) => (input: TenantLimitInput): number => resolveLimit(key, input);

/** Monthly data-ingestion allowance (bytes); -1 = unlimited. */
export const resolveIngestionMonthlyBytes = monthlyResolver('ingestionMonthlyBytes');
/** Monthly error-event allowance (count); -1 = unlimited. */
export const resolveErrorEventsMonthly = monthlyResolver('errorEventsMonthly');
/** Monthly feedback-submission allowance (count); -1 = unlimited. */
export const resolveFeedbackSubmissionsMonthly = monthlyResolver('feedbackSubmissionsMonthly');
/** Monthly outbound-fetch allowance (count); -1 = unlimited. */
export const resolveOutboundFetchesMonthly = monthlyResolver('outboundFetchesMonthly');
/** Monthly cloud-agent-run allowance (count); -1 = unlimited. */
export const resolveCloudRunsMonthly = monthlyResolver('cloudRunsMonthly');
/** Monthly Stage Sandbox run allowance (count); -1 = unlimited. */
export const resolveStageSandboxRunsMonthly = monthlyResolver('stageSandboxRunsMonthly');

/**
 * Concurrent cloud-run ceiling (count); -1 = unlimited. A `-1` override lifts it; a
 * superadmin is lifted by the shared tenant-cap policy
 * (`application/shared/monthlyTenantCap`), not here.
 */
export function resolveConcurrentCloudRuns(input: Omit<TenantLimitInput, 'isSuperadmin'>): number {
  return resolveLimit('maxConcurrentCloudRuns', input, { superadminUnlimited: false });
}

/**
 * A tenant's daily image-credit limit from its per-tenant override + plan default
 * (-1 unlimited, >= 0 explicit, null the plan default). Single source of truth so the
 * gateway gate and any display agree.
 */
export function resolveImageCreditsDailyLimit(
  override: number | null | undefined,
  plan: TenantPlan,
): number {
  return resolveOverriddenLimit(override, getLimits(plan).imageCreditsDailyLimit);
}

/** A tenant's daily video-seconds allowance; -1 = unlimited. Plan default only —
 *  there is no per-tenant override column (yet), so the superadmin bypass in the
 *  media gate is the only lift. */
export function resolveVideoSecondsDailyLimit(plan: TenantPlan): number {
  return getLimits(plan).videoSecondsDailyLimit;
}
