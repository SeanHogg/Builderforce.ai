/**
 * THE MONTHLY ALLOWANCE GRANT — a paid plan period becomes AI credits.
 *
 * One paid invoice = one billing period = one grant of `resolveAiCreditsMonthly` (per-seat
 * credits x seats). The grant EXPIRES AT PERIOD END: the allowance does not roll over, so
 * what a tenant keeps past the period is only what it bought as a pack. The reference is
 * the invoice, so a redelivered webhook grants once.
 *
 * A plan with no allowance (Free) and an unlimited one (`-1`) grant nothing: Free has
 * nothing to give and an unlimited plan is never debited by a balance.
 */
import type { Db } from '../../infrastructure/database/connection';
import type { Env } from '../../env';
import type { TenantPlan } from '../../domain/shared/types';
import { UNLIMITED } from '../../domain/tenant/limitResolver';
import { resolveAiCreditsMonthly } from '../../domain/tenant/PlanLimits';
import { grantCredits } from './creditLedger';

export const planCreditReference = (invoiceId: string): string => `plan-credits:${invoiceId}`;

export type PlanCreditGrantResult =
  | { granted: true; credits: number }
  /** Nothing owed: a zero or unlimited allowance, or this invoice was already granted. */
  | { granted: false; credits: number; reason: 'no_allowance' | 'unlimited' | 'already_granted' };

export interface PlanCreditGrantInput {
  tenantId: number;
  plan: TenantPlan;
  seats: number;
  invoiceId: string;
  periodEnd: Date;
}

export async function grantPlanCredits(db: Db, env: Env, input: PlanCreditGrantInput): Promise<PlanCreditGrantResult> {
  const credits = resolveAiCreditsMonthly({
    effectivePlan: input.plan,
    tenantUsageOverride: null,
    seats: Math.max(1, input.seats),
  });
  if (credits === UNLIMITED) return { granted: false, credits: 0, reason: 'unlimited' };
  if (credits <= 0) return { granted: false, credits: 0, reason: 'no_allowance' };

  const applied = await grantCredits(db, env, {
    tenantId: input.tenantId,
    credits,
    reference: planCreditReference(input.invoiceId),
    memo: 'Monthly plan AI credits',
    expiresAt: input.periodEnd,
    metadata: { kind: 'plan', plan: input.plan, seats: input.seats, invoiceId: input.invoiceId },
  });
  return applied ? { granted: true, credits } : { granted: false, credits, reason: 'already_granted' };
}
