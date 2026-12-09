import { TenantPlan, type TenantBillingCycle } from '../../domain/shared/types';
import { ValidationError } from '../../domain/shared/errors';
import type { CheckoutSessionOpts } from '../../infrastructure/payment/PaymentProvider';

/** What a Pro/Teams checkout needs; the pricing fields come from the published pricing document, never the browser cart. */
export interface CheckoutSessionInput {
  targetPlan?: TenantPlan.PRO | TenantPlan.TEAMS;
  billingCycle: TenantBillingCycle;
  billingEmail: string;
  /** Required for Teams plan */
  seats?: number;
  /** The Teams seat minimum, read from the published pricing document by the caller. */
  minimumSeats: number;
  /** Published server-side pricing; never sourced from the browser cart. */
  currency: string;
  unitAmountCents: number;
  productName: string;
  successUrl: string;
  cancelUrl: string;
  discount?: CheckoutSessionOpts['discount'];
  salesReferralId?: string;
}

/**
 * Validate the published pricing and the requested Teams seat count, and return the plan
 * and the seats to bill. Teams enforces the volume-pricing minimum; Pro is single-seat.
 */
export function resolveCheckoutPlan(input: CheckoutSessionInput): { targetPlan: TenantPlan.PRO | TenantPlan.TEAMS; seats: number } {
  const targetPlan = input.targetPlan ?? TenantPlan.PRO;
  const minimumSeats = input.minimumSeats;

  if (!/^[A-Z]{3}$/.test(input.currency) || !Number.isInteger(input.unitAmountCents) || input.unitAmountCents <= 0) {
    throw new ValidationError('Published subscription pricing is invalid');
  }

  if (targetPlan === TenantPlan.TEAMS) {
    const requestedSeats = input.seats ?? minimumSeats;
    if (requestedSeats < minimumSeats) {
      throw new ValidationError(`Teams plan requires at least ${minimumSeats} seats`);
    }
  }

  return {
    targetPlan,
    seats: targetPlan === TenantPlan.TEAMS ? Math.max(input.seats ?? minimumSeats, minimumSeats) : 1,
  };
}
