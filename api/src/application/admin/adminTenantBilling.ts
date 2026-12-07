/**
 * How the superadmin directory reads a workspace's plan — "is it paid, is it
 * trialing, is it still on the legacy limits" — derived ONLY from the canonical
 * domain rules (`effectivePlanOf` → `resolveEffectivePlan`, `isPaidPlan`,
 * `isTrialActive`, `isOnLegacyLimits`).
 *
 * The directory used to answer this in SQL (`CASE WHEN plan = 'pro' AND
 * billing_status = 'active'`), which read every paying Teams workspace as free and
 * ignored trials entirely. Pure, so the workspace list and the user list (a user's
 * best workspace) share one projection and a test pins it without a database.
 */
import { PLAN_TIERS, isPaidPlan, type PlanTier } from '@builderforce/spend-contract';
import { TenantBillingStatus } from '../../domain/shared/types';
import { isTrialActive } from '../../domain/tenant/effectivePlan';
import { isOnLegacyLimits } from '../../domain/tenant/tenantLimits';
import { effectivePlanOf } from '../tenant/tenantPlanSnapshot';

/** The tenant columns the projection reads (raw SQL rows: dates may arrive as strings). */
export interface TenantBillingRow {
  plan?: string | null;
  billingStatus?: string | null;
  trialEndsAt?: Date | string | null;
  isDemo?: boolean | null;
  limitsEffectiveFrom?: Date | string | null;
  planChangeNotifiedAt?: Date | string | null;
  createdAt?: Date | string | null;
}

export interface TenantBillingState {
  /** The plan the workspace is served under right now (trial and billing status applied). */
  effectivePlan: PlanTier;
  /** A real, active paid subscription on a paid plan — a trial or a demo workspace is not paid. */
  isPaid: boolean;
  /** Inside an unexpired trial window. */
  isTrialing: boolean;
  /** ISO end of the trial window; null when the workspace never trialed. */
  trialEndsAt: string | null;
  /** Still on the frozen pre-change limits (`LEGACY_PLAN_LIMITS`). */
  legacyLimits: boolean;
}

const iso = (value: Date | string | null | undefined): string | null =>
  value == null ? null : new Date(value).toISOString();

export function tenantBillingState(row: TenantBillingRow, now: Date = new Date()): TenantBillingState {
  const effectivePlan = effectivePlanOf(row, now) as PlanTier;
  const trialEndsAt = row.trialEndsAt ? new Date(row.trialEndsAt) : null;
  return {
    effectivePlan,
    isPaid: row.billingStatus === TenantBillingStatus.ACTIVE && isPaidPlan(effectivePlan) && row.isDemo !== true,
    isTrialing: isTrialActive((row.billingStatus ?? TenantBillingStatus.NONE) as TenantBillingStatus, trialEndsAt, now),
    trialEndsAt: iso(row.trialEndsAt),
    legacyLimits: isOnLegacyLimits({
      effectivePlan,
      limitsEffectiveFrom: row.limitsEffectiveFrom ?? null,
      planChangeNotifiedAt: row.planChangeNotifiedAt ?? null,
      createdAt: row.createdAt ?? null,
    }, now),
  };
}

/** A user's best workspace: the highest effective plan across them, and whether any is paid. */
export function highestWorkspacePlan(
  rows: readonly TenantBillingRow[],
  now: Date = new Date(),
): { highestPlan: PlanTier; hasPaidWorkspace: boolean } {
  let rank = 0;
  let hasPaidWorkspace = false;
  for (const row of rows) {
    const state = tenantBillingState(row, now);
    rank = Math.max(rank, PLAN_TIERS.indexOf(state.effectivePlan));
    hasPaidWorkspace ||= state.isPaid;
  }
  return { highestPlan: PLAN_TIERS[rank] ?? 'free', hasPaidWorkspace };
}
