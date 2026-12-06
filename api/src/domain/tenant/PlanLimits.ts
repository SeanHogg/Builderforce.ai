import type { TenantPlan } from '../shared/types';
import { getLimits } from './planLimitTable';
import {
  hasUnlimitedUsageOverride,
  resolveLimit,
  resolvePerSeatLimit,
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
 * Resolve a tenant's effective DAILY text-token burst limit from its superadmin
 * override + plan defaults. THE single resolver — the gateway gate and the
 * consumption meter both call this, so the cap shown equals the cap enforced.
 * `-1` = unlimited (gate skipped).
 *
 * The monthly token allowance and the AI-token credit lift are gone: monthly
 * spend is bounded by the AI-credit wallet (`application/credits`), and the daily
 * limit is only an abuse/burst guard.
 *   • override === -1 (or superadmin) → unlimited.
 *   • override >= 0  → that explicit daily value.
 *   • override null  → the plan's default daily burst limit.
 */
export interface ResolvedTokenLimits {
  /** Daily cap; -1 = unlimited. */
  dailyLimit: number;
}

export function resolveTokenLimits(input: TenantLimitInput): ResolvedTokenLimits {
  if (hasUnlimitedUsageOverride(input) || input.isSuperadmin) {
    return { dailyLimit: UNLIMITED };
  }
  const override = input.tenantUsageOverride;
  if (override !== null && override >= 0) return { dailyLimit: override };
  return { dailyLimit: resolveLimit('tokenDailyLimit', input) };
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

/** Tenant-data storage allowance in bytes: per-seat bytes x seats; -1 = unlimited. */
export const resolveDataStorageBytes = (input: TenantLimitInput & { seats: number }): number =>
  resolvePerSeatLimit('dataStorageBytesPerSeat', input);
/** Container minutes per month: per-seat minutes x seats; -1 = unlimited. */
export const resolveContainerMinutesMonthly = (input: TenantLimitInput & { seats: number }): number =>
  resolvePerSeatLimit('containerMinutesMonthlyPerSeat', input);
/** AI credits per month: per-seat credits x seats; -1 = unlimited. */
export const resolveAiCreditsMonthly = (input: TenantLimitInput & { seats: number }): number =>
  resolvePerSeatLimit('aiCreditsMonthlyPerSeat', input);
/** How many days of tenant history (chat, canvas events, recordings) the plan keeps. */
export const resolveHistoryRetentionDays = (plan: TenantPlan): number => getLimits(plan).historyRetentionDays;

/**
 * Concurrent cloud-run ceiling (count); -1 = unlimited. A `-1` override lifts it; a
 * superadmin is lifted by the shared tenant-cap policy
 * (`application/shared/monthlyTenantCap`), not here.
 */
export function resolveConcurrentCloudRuns(input: Omit<TenantLimitInput, 'isSuperadmin'>): number {
  return resolveLimit('maxConcurrentCloudRuns', input, { superadminUnlimited: false });
}
