import { describe, expect, it } from 'vitest';
import { apiUsdOf, chargeFor, creditsOf } from './chargeFor';
import { API_FREE_MODEL_DEFAULT_KEY_RPM, apiPriceCardView, freeModelKeyRpm } from './apiPriceCard';

const apiCall = (over: Record<string, unknown> = {}) => ({
  kind: 'model' as const,
  surface: 'api' as const,
  vendorCostMillicents: 10_000,
  byoFunded: false,
  freeRoute: false,
  api: { requestNumber: 1 },
  ...over,
});

describe('chargeFor — the api surface', () => {
  it('regression: charges api_usd lines, never credits', () => {
    const lines = chargeFor(apiCall(), { plan: 'pro' });
    expect(lines.every((line) => line.wallet === 'api_usd')).toBe(true);
    expect(apiUsdOf(lines)).toBe(12);
    expect(creditsOf(lines)).toBe(0);
  });

  it('the in-app surface is unchanged: credits, never api_usd', () => {
    const lines = chargeFor({ ...apiCall(), surface: 'app' }, { plan: 'pro' });
    expect(lines.every((line) => line.wallet === 'credits')).toBe(true);
  });

  it('a call without api facts has no api lines (the surface needs its facts)', () => {
    expect(chargeFor(apiCall({ api: undefined }), { plan: 'pro' })).toEqual([]);
  });

  it('a container charge on the api surface has no lines', () => {
    expect(chargeFor({ kind: 'container_minutes', surface: 'api', overageMinutes: 10 }, { plan: 'pro' })).toEqual([]);
  });
});

describe('freeModelKeyRpm', () => {
  it('regression: a key with no rpm of its own gets the published default on free models', () => {
    expect(freeModelKeyRpm(null)).toBe(API_FREE_MODEL_DEFAULT_KEY_RPM);
    expect(freeModelKeyRpm(0)).toBe(API_FREE_MODEL_DEFAULT_KEY_RPM);
    expect(freeModelKeyRpm(120)).toBe(120);
  });
});

describe('apiPriceCardView', () => {
  it('matches the cross-slice contract GET /api/pricing/api serves', () => {
    expect(apiPriceCardView()).toEqual({
      passThroughFeePct: 5.5,
      requestFeeCents: 1,
      volumeTiers: [
        { fromRequests: 0, feeCents: 1, minPctOfVendorCost: 0.5 },
        { fromRequests: 100_000, feeCents: 0.5, minPctOfVendorCost: 0.5 },
        { fromRequests: 1_000_000, feeCents: 0.2, minPctOfVendorCost: 0.5 },
      ],
      savingsSharePct: 25,
      minimumTopUpCents: 1_000,
      freeModelKeyRpm: 60,
      byo: { freeRequestFeeCents: 1, paidRequestFeeCents: 0 },
    });
  });
});
