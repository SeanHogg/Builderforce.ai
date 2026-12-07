import type { PlanTier } from '@builderforce/spend-contract';
import { TenantPlan } from '../shared/types';
import { parsePlan } from './effectivePlan';
import { LEGACY_PLAN_LIMITS, type GrandfatheredPlan } from './legacyPlanLimits';
import { PLAN_LIMITS, type PlanLimits } from './planLimitTable';

/**
 * ONE answer to "which limits does this tenant get right now".
 *
 * A plan-limit change applies to NEW billing periods: a paid subscriber stamped with a
 * future `limits_effective_from` keeps {@link LEGACY_PLAN_LIMITS} until that instant, and so does
 * an unstamped, not-yet-noticed paid tenant created before {@link PLAN_LIMITS_CUTOVER_AT};
 * everyone else (a new tenant, a free tenant, a passed date) gets the current {@link PLAN_LIMITS}. This replaces every `getLimits(plan)` read, so no gate can
 * apply the new table to a grandfathered subscriber by accident.
 */
/** The grandfathering columns of a tenant row, as `effectiveLimitsFrom` reads them. */
export interface LimitsStampFields {
  /** `tenants.limits_effective_from`; null/absent = not stamped yet. */
  limitsEffectiveFrom?: Date | string | null;
  /** `tenants.plan_change_notified_at`; null/absent = the notice has not run for this tenant. */
  planChangeNotifiedAt?: Date | string | null;
  /** `tenants.created_at`; absent = unknown, treated as a new tenant. */
  createdAt?: Date | string | null;
}

export interface TenantLimitsInput extends LimitsStampFields {
  /** The plan the tenant is entitled to right now (trial and billing status applied). */
  effectivePlan: TenantPlan | PlanTier;
}

/**
 * Cutover marker: the instant the new plan table went live (the deploy date). A tenant created
 * before it is an existing subscriber (spec 7.1) and keeps legacy limits until stamped.
 */
export const PLAN_LIMITS_CUTOVER_AT = new Date('2026-12-06T00:00:00.000Z');

/** Stand-in stamp for an existing, not-yet-noticed subscriber: legacy limits until the notice operation stamps a real date. */
const LEGACY_UNTIL_NOTICED = new Date('9999-12-31T00:00:00.000Z');

/**
 * The instant the current limits start applying: the stamp when there is one, else a far-future
 * stand-in for a pre-cutover tenant the notice has not reached, else null (current limits now).
 * ONE place for the rule, so the cached plan snapshot and every direct row reader agree.
 */
export function effectiveLimitsFrom(tenant: LimitsStampFields | null | undefined): Date | string | null {
  if (!tenant) return null;
  if (tenant.limitsEffectiveFrom != null) return tenant.limitsEffectiveFrom;
  if (tenant.planChangeNotifiedAt != null || tenant.createdAt == null) return null;
  const created = new Date(tenant.createdAt).getTime();
  return Number.isFinite(created) && created < PLAN_LIMITS_CUTOVER_AT.getTime() ? LEGACY_UNTIL_NOTICED : null;
}

function isGrandfathered(plan: TenantPlan): plan is GrandfatheredPlan {
  return plan === TenantPlan.PRO || plan === TenantPlan.TEAMS;
}

/** True while the tenant is still on its pre-change limits. */
export function isOnLegacyLimits(tenant: TenantLimitsInput, now: Date = new Date()): boolean {
  const stamp = effectiveLimitsFrom(tenant);
  if (!isGrandfathered(parsePlan(tenant.effectivePlan)) || stamp == null) return false;
  const from = new Date(stamp).getTime();
  return Number.isFinite(from) && now.getTime() < from;
}

export function resolveTenantLimits(tenant: TenantLimitsInput, now: Date = new Date()): PlanLimits {
  const plan = parsePlan(tenant.effectivePlan);
  if (isGrandfathered(plan) && isOnLegacyLimits(tenant, now)) return LEGACY_PLAN_LIMITS[plan];
  return PLAN_LIMITS[plan];
}

/** A bare plan (a tenant with no grandfathering stamp, so the current table) or a full tenant input. */
export type TenantLimitsSubject = TenantPlan | PlanTier | TenantLimitsInput;

/** {@link resolveTenantLimits} for a caller that may hold only a plan. */
export function resolveSubjectLimits(subject: TenantLimitsSubject, now: Date = new Date()): PlanLimits {
  return resolveTenantLimits(typeof subject === 'string' ? { effectivePlan: subject } : subject, now);
}
