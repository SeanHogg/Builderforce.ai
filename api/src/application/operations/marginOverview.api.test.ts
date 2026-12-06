import { describe, expect, it } from 'vitest';
import { computeMargin } from './marginOverview';
import { PAYMENT_FEE_FIXED_CENTS, PAYMENT_FEE_RATE } from './unitCosts';

const base = { month: '2026-12', tenants: [], aiCosts: [], databases: [], now: new Date('2026-12-06T00:00:00Z') };
const apiLine = (inputs: Parameters<typeof computeMargin>[0]) => computeMargin(inputs).plans.find((plan) => plan.plan === 'api')!;

describe('margin strip — API line revenue', () => {
  it('regression: API top-ups are the API line revenue (was always zero), with a fee per top-up', () => {
    const line = apiLine({
      ...base,
      aiCosts: [{ tenantId: 1, channel: 'api', millicents: 200_000 }],
      apiTopUps: { cents: 10_000, count: 2 },
    });
    expect(line.revenueCents).toBe(10_000);
    expect(line.aiCostCents).toBe(200);
    expect(line.paymentFeeCents).toBe(Math.round(10_000 * PAYMENT_FEE_RATE + 2 * PAYMENT_FEE_FIXED_CENTS));
    expect(line.marginPct).not.toBeNull();
  });

  it('stays at zero revenue and no margin when nothing was topped up', () => {
    expect(apiLine(base)).toMatchObject({ revenueCents: 0, marginPct: null });
  });
});
