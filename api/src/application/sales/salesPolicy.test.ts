import { describe, expect, it } from 'vitest';
import { commissionCents, commissionPercentToBps, salesDealRevenueCents, salesRevenueForecast } from './salesPolicy';

describe('sales commission policy', () => {
  it('uses authoritative plan pricing and the Teams minimum seat commitment', () => {
    expect(salesDealRevenueCents('pro', 'monthly')).toBe(1_500);
    expect(salesDealRevenueCents('pro', 'yearly')).toBe(14_400);
    expect(salesDealRevenueCents('teams', 'monthly', 1)).toBe(3_600);
    expect(salesDealRevenueCents('teams', 'yearly', 8)).toBe(96_000);
  });

  it('regression: deals are valued from the published pricing document, not a hard-coded table', () => {
    const published = { currency: 'USD', pro: { monthly: 20, yearly: 200, yearlySavingsPercent: 17 }, teams: { perSeatMonthly: 10, perSeatYearly: 100, yearlySavingsPercent: 17, minimumSeats: 4 }, managedAgentHost: { perAgentHostMonthly: 30 } };
    expect(salesDealRevenueCents('pro', 'monthly', undefined, published)).toBe(2_000);
    expect(salesDealRevenueCents('teams', 'monthly', 1, published)).toBe(4_000);
    expect(salesDealRevenueCents('teams', 'yearly', 6, published)).toBe(60_000);
  });

  it('rejects malformed or out-of-range percentages', () => {
    expect(commissionPercentToBps(undefined)).toBeNull();
    expect(commissionPercentToBps(Number.NaN)).toBeNull();
    expect(commissionPercentToBps(-0.01)).toBeNull();
    expect(commissionPercentToBps(100.01)).toBeNull();
    expect(commissionPercentToBps(12.25)).toBe(1_225);
  });

  it('calculates rounded commissions and conversion goals', () => {
    expect(commissionCents(2_900, 1_225)).toBe(355);
    expect(salesRevenueForecast(10_000, [{ ruleKey: 'pro:monthly', plan: 'pro', billingCycle: 'monthly', referralBps: 1_000, salesBps: 2_000 }])[0]).toMatchObject({ conversionsRequired: 7, referralCommissionPerConversionCents: 150, salesCommissionPerConversionCents: 300 });
  });
});
