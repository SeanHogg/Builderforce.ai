import { describe, expect, it } from 'vitest';
import type { PlanTier } from '@builderforce/spend-contract';
import { byoServiceFee, creditsForContainerMinutes, creditsForVendorCostMillicents } from './apiPriceCard';
import { chargeFor, creditsOf, type ModelCharge } from './chargeFor';

const PLANS: PlanTier[] = ['free', 'pro', 'teams'];

const modelCall = (over: Partial<ModelCharge> = {}): ModelCharge => ({
  kind: 'model', surface: 'app', vendorCostMillicents: 900, byoFunded: false, freeRoute: false, ...over,
});

describe('byoServiceFee', () => {
  it('Free BYO charges one credit, paid BYO charges none', () => {
    expect(byoServiceFee('free')).toBe(1);
    expect(byoServiceFee('pro')).toBe(0);
    expect(byoServiceFee('teams')).toBe(0);
  });
});

describe('creditsForVendorCostMillicents', () => {
  it('rounds every fraction up and never charges below cost', () => {
    expect(creditsForVendorCostMillicents(0)).toBe(0);
    expect(creditsForVendorCostMillicents(1)).toBe(1);
    expect(creditsForVendorCostMillicents(300)).toBe(1);
    expect(creditsForVendorCostMillicents(301)).toBe(2);
  });

  it('treats a non-finite cost as zero rather than charging NaN', () => {
    expect(creditsForVendorCostMillicents(Number.NaN)).toBe(0);
    expect(creditsForVendorCostMillicents(-5)).toBe(0);
  });

  it('regression: every credit debit equals ceil(vendor_cost / 0.30 / 0.01)', () => {
    for (const millicents of [1, 7, 299, 300, 301, 1_000, 12_345, 99_999, 100_000, 250_000]) {
      const usd = millicents / 100_000;
      const spec = Math.ceil(Number((usd / 0.30 / 0.01).toFixed(9)));
      expect(creditsForVendorCostMillicents(millicents)).toBe(spec);
    }
  });
});

describe('creditsForContainerMinutes', () => {
  it('prices minutes by the same rule: ceil(minutes x vendor rate / 0.30 / 0.01)', () => {
    for (const minutes of [1, 2, 10, 100, 500]) {
      const spec = Math.ceil(Number((minutes * 0.00123 / 0.30 / 0.01).toFixed(9)));
      expect(creditsForContainerMinutes(minutes)).toBe(spec);
    }
    expect(creditsForContainerMinutes(0)).toBe(0);
  });
});

describe('chargeFor matrix (plan x BYO x Auto)', () => {
  it.each(PLANS)('%s: a paid-model call debits ceil(cost) credits as a tokens line', (plan) => {
    expect(chargeFor(modelCall({ vendorCostMillicents: 900 }), { plan }))
      .toEqual([{ wallet: 'credits', amountMinor: 3, reason: 'tokens' }]);
  });

  it.each(PLANS)('%s: Auto debits nothing, even when a cost is recorded', (plan) => {
    expect(chargeFor(modelCall({ freeRoute: true, vendorCostMillicents: 900 }), { plan })).toEqual([]);
    expect(chargeFor(modelCall({ vendorCostMillicents: 0 }), { plan })).toEqual([]);
  });

  it('Free BYO charges the one-credit service fee only', () => {
    expect(chargeFor(modelCall({ byoFunded: true, vendorCostMillicents: 0 }), { plan: 'free' }))
      .toEqual([{ wallet: 'credits', amountMinor: 1, reason: 'byo_service_fee' }]);
  });

  it.each(['pro', 'teams'] as PlanTier[])('%s BYO charges nothing', (plan) => {
    expect(chargeFor(modelCall({ byoFunded: true, vendorCostMillicents: 0 }), { plan })).toEqual([]);
  });

  it('a BYO call never pays token credits even if a cost were recorded', () => {
    const lines = chargeFor(modelCall({ byoFunded: true, vendorCostMillicents: 5_000 }), { plan: 'free' });
    expect(lines.map((line) => line.reason)).toEqual(['byo_service_fee']);
  });

  it('an own-machine BYO call is outside the platform fee', () => {
    expect(chargeFor(modelCall({ byoFunded: true, ownMachine: true, vendorCostMillicents: 0 }), { plan: 'free' })).toEqual([]);
  });

  it('container minutes past the allowance debit credits; none past it debit nothing', () => {
    expect(chargeFor({ kind: 'container_minutes', surface: 'app', overageMinutes: 100 }, { plan: 'pro' }))
      .toEqual([{ wallet: 'credits', amountMinor: creditsForContainerMinutes(100), reason: 'container_minutes' }]);
    expect(chargeFor({ kind: 'container_minutes', surface: 'app', overageMinutes: 0 }, { plan: 'pro' })).toEqual([]);
  });

  it('the api surface has no lines yet: its rules are the Phase 7 extension point', () => {
    expect(chargeFor(modelCall({ surface: 'api' }), { plan: 'pro' })).toEqual([]);
  });

  it('creditsOf sums only the credits wallet', () => {
    expect(creditsOf([
      { wallet: 'credits', amountMinor: 2, reason: 'tokens' },
      { wallet: 'api_usd', amountMinor: 50, reason: 'request_fee' },
      { wallet: 'credits', amountMinor: 1, reason: 'byo_service_fee' },
    ])).toBe(3);
  });
});
