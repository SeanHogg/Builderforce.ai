import { describe, expect, it } from 'vitest';
import { TenantBillingCycle, TenantPlan } from '../../domain/shared/types';
import { resolveCheckoutPlan, type CheckoutSessionInput } from './checkoutPlanInput';

const input = (over: Partial<CheckoutSessionInput> = {}): CheckoutSessionInput => ({
  billingCycle: TenantBillingCycle.MONTHLY, billingEmail: 'a@b.co', minimumSeats: 3,
  currency: 'USD', unitAmountCents: 1000, productName: 'p', successUrl: 's', cancelUrl: 'c', ...over,
});

describe('resolveCheckoutPlan', () => {
  it('defaults to Pro, billed as one seat', () => {
    expect(resolveCheckoutPlan(input({ seats: 9 }))).toEqual({ targetPlan: TenantPlan.PRO, seats: 1 });
  });

  it('regression: Teams bills the requested seats and refuses fewer than the minimum', () => {
    expect(resolveCheckoutPlan(input({ targetPlan: TenantPlan.TEAMS, seats: 5 })).seats).toBe(5);
    expect(resolveCheckoutPlan(input({ targetPlan: TenantPlan.TEAMS })).seats).toBe(3);
    expect(() => resolveCheckoutPlan(input({ targetPlan: TenantPlan.TEAMS, seats: 2 }))).toThrow('Teams plan requires at least 3 seats');
  });

  it('regression: invalid published pricing is refused', () => {
    expect(() => resolveCheckoutPlan(input({ currency: 'usd' }))).toThrow('Published subscription pricing is invalid');
    expect(() => resolveCheckoutPlan(input({ unitAmountCents: 0 }))).toThrow('Published subscription pricing is invalid');
  });
});
