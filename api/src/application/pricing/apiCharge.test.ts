import { describe, expect, it } from 'vitest';
import { allocateCents, apiChargeParts, apiHoldCents, apiModelLines, routerSavedMillicents, type ApiModelCall } from './apiCharge';
import { apiRequestFeeMillicents, passThroughMillicents } from './apiPriceCard';

const call = (over: Omit<Partial<ApiModelCall>, 'api'> & { api?: Partial<ApiModelCall['api']> } = {}): ApiModelCall => ({
  plan: 'pro',
  vendorCostMillicents: 10_000,
  byoFunded: false,
  freeRoute: false,
  ...over,
  api: { requestNumber: 1, ...over.api },
});
const total = (lines: ReadonlyArray<{ amountMinor: number }>): number => lines.reduce((sum, l) => sum + l.amountMinor, 0);

describe('passThroughMillicents', () => {
  it('is the billed cost plus the pass-through fee, rounded up', () => {
    expect(passThroughMillicents(10_000)).toBe(10_550);
    expect(passThroughMillicents(0)).toBe(0);
    expect(passThroughMillicents(3)).toBe(4);
  });
});

describe('apiRequestFeeMillicents — volume tiers', () => {
  it('regression: tiers switch after 100k and after 1M requests in the month', () => {
    expect(apiRequestFeeMillicents(1, 1_000)).toBe(1_000);
    expect(apiRequestFeeMillicents(100_000, 1_000)).toBe(1_000);
    expect(apiRequestFeeMillicents(100_001, 1_000)).toBe(500);
    expect(apiRequestFeeMillicents(1_000_000, 1_000)).toBe(500);
    expect(apiRequestFeeMillicents(1_000_001, 1_000)).toBe(200);
  });

  it('each tier fee is at least 0.5% of the call vendor cost', () => {
    expect(apiRequestFeeMillicents(1_000_001, 1_000_000)).toBe(5_000);
    expect(apiRequestFeeMillicents(100_001, 1_000_000)).toBe(5_000);
    expect(apiRequestFeeMillicents(1_000_001, 10_000)).toBe(200);
  });
});

describe('apiModelLines — pass-through', () => {
  it('regression: the debit is billed cost x 1.055 plus the tier fee, rounded up once', () => {
    const lines = apiModelLines(call());
    expect(lines).toEqual([
      { reason: 'tokens', amountMinor: 11 },
      { reason: 'request_fee', amountMinor: 1 },
    ]);
    expect(total(lines)).toBe(Math.ceil((10_550 + 1_000) / 1_000));
  });

  it('a cheap call is not charged a cent per line: the lines add up to the total rounded up once', () => {
    expect(total(apiModelLines(call({ vendorCostMillicents: 100 })))).toBe(Math.ceil((passThroughMillicents(100) + 1_000) / 1_000));
  });

  it('a free model costs no tokens and pays the request fee', () => {
    expect(apiModelLines(call({ vendorCostMillicents: 0 }))).toEqual([{ reason: 'request_fee', amountMinor: 1 }]);
    expect(apiModelLines(call({ freeRoute: true, vendorCostMillicents: 50_000 }))).toEqual([{ reason: 'request_fee', amountMinor: 1 }]);
  });

  it('uses the volume tier of the call ordinal', () => {
    const lines = apiModelLines(call({ vendorCostMillicents: 0, api: { requestNumber: 1_000_001 } }));
    expect(lines).toEqual([{ reason: 'request_fee', amountMinor: 1 }]);
    expect(apiChargeParts(call({ vendorCostMillicents: 0, api: { requestNumber: 1_000_001 } })).requestFee).toBe(200);
  });
});

describe('apiModelLines — router', () => {
  const router = (baselineCostMillicents: number, routedCostMillicents: number) => ({ baselineCostMillicents, routedCostMillicents });

  it('adds the savings share against the baseline', () => {
    const parts = apiChargeParts(call({ api: { router: router(100_000, 10_000) } }));
    expect(parts).toEqual({ tokens: 10_550, requestFee: 1_000, savingsShare: 22_500 });
    expect(apiModelLines(call({ api: { router: router(100_000, 10_000) } }))).toEqual([
      { reason: 'tokens', amountMinor: 11 },
      { reason: 'request_fee', amountMinor: 1 },
      { reason: 'savings_share', amountMinor: 23 },
    ]);
  });

  it('regression: the routed total never exceeds the baseline cost plus the request fee', () => {
    for (const routed of [0, 5_000, 9_900, 10_000, 15_000, 80_000]) {
      const lines = apiModelLines(call({ vendorCostMillicents: routed, api: { router: router(10_000, routed) } }));
      expect(total(lines)).toBeLessThanOrEqual(Math.ceil((10_000 + 1_000) / 1_000));
    }
    const capped = apiChargeParts(call({ vendorCostMillicents: 9_900, api: { router: router(10_000, 9_900) } }));
    expect(capped.tokens + capped.savingsShare).toBeLessThanOrEqual(10_000);
  });

  it('a baseline with no price is no baseline: plain pass-through, never a zero ceiling', () => {
    expect(apiModelLines(call({ api: { router: router(0, 10_000) } }))).toEqual(apiModelLines(call()));
  });

  it('saved is what the baseline would have cost minus the routed cost, never negative', () => {
    expect(routerSavedMillicents(router(100_000, 10_000))).toBe(90_000);
    expect(routerSavedMillicents(router(1_000, 5_000))).toBe(0);
    expect(routerSavedMillicents(undefined)).toBe(0);
  });
});

describe('apiModelLines — BYOK', () => {
  it('regression: Free pays the request fee only', () => {
    expect(apiModelLines(call({ plan: 'free', byoFunded: true, vendorCostMillicents: 0 }))).toEqual([{ reason: 'request_fee', amountMinor: 1 }]);
  });

  it('regression: a paid plan pays nothing', () => {
    expect(apiModelLines(call({ plan: 'pro', byoFunded: true, vendorCostMillicents: 0 }))).toEqual([]);
  });

  it('a paid plan pays only the savings share on builderforce/auto', () => {
    const lines = apiModelLines(call({
      plan: 'pro', byoFunded: true, vendorCostMillicents: 0,
      api: { router: { baselineCostMillicents: 100_000, routedCostMillicents: 20_000 } },
    }));
    expect(lines).toEqual([{ reason: 'savings_share', amountMinor: 20 }]);
  });

  it('Free pays the fee and the savings share', () => {
    const lines = apiModelLines(call({
      plan: 'free', byoFunded: true, vendorCostMillicents: 0,
      api: { router: { baselineCostMillicents: 100_000, routedCostMillicents: 20_000 } },
    }));
    expect(lines).toEqual([{ reason: 'request_fee', amountMinor: 1 }, { reason: 'savings_share', amountMinor: 20 }]);
  });
});

describe('apiModelLines — a call the caller broke', () => {
  it('regression: a caller 4xx pays the request fee only', () => {
    expect(apiModelLines(call({ vendorCostMillicents: 0, api: { callerError: true } }))).toEqual([{ reason: 'request_fee', amountMinor: 1 }]);
  });

  it('on a paid plan with BYOK a caller 4xx costs nothing', () => {
    expect(apiModelLines(call({ byoFunded: true, vendorCostMillicents: 0, api: { callerError: true } }))).toEqual([]);
  });
});

describe('allocateCents', () => {
  it('lines are the cumulative ceiling differences', () => {
    expect(allocateCents([
      { reason: 'tokens', millicents: 400 },
      { reason: 'request_fee', millicents: 400 },
      { reason: 'savings_share', millicents: 400 },
    ])).toEqual([
      { reason: 'tokens', amountMinor: 1 },
      { reason: 'savings_share', amountMinor: 1 },
    ]);
  });
});

describe('apiHoldCents', () => {
  const base = { plan: 'pro' as const, requestNumber: 1, maxCostMillicents: 10_000, byoFunded: false, routerRequested: false };

  it('holds the prompt plus max output at list price, plus the fees', () => {
    expect(apiHoldCents(base)).toBe(12);
  });

  it('holds at least one cent when the platform key serves the call', () => {
    expect(apiHoldCents({ ...base, maxCostMillicents: 0 })).toBe(1);
  });

  it('holds nothing for paid-plan BYOK that is not routed, one cent on Free', () => {
    expect(apiHoldCents({ ...base, byoFunded: true })).toBe(0);
    expect(apiHoldCents({ ...base, byoFunded: true, plan: 'free' })).toBe(1);
  });

  it('holds the savings share for routed BYOK', () => {
    expect(apiHoldCents({ ...base, byoFunded: true, routerRequested: true, maxCostMillicents: 100_000 })).toBe(25);
  });
});
