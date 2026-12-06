import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ cached: vi.fn() }));
vi.mock('../../infrastructure/cache/readThroughCache', () => ({
  getOrSetCached: (...a: unknown[]) => mocks.cached(...a),
}));

import { apiPriceCardView } from '../../application/pricing/apiPriceCard';
import { API_PRICE_CARD_CACHE_KEY, createApiPricingRoutes } from './apiPricingRoutes';

beforeEach(() => {
  vi.clearAllMocks();
  mocks.cached.mockImplementation(async (_env: unknown, _key: string, loader: () => Promise<unknown>) => loader());
});

describe('GET /api/pricing/api', () => {
  it('serves the price card the debit constants produce, publicly and edge-cacheable', async () => {
    const res = await createApiPricingRoutes().request('/', {}, {});
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual(apiPriceCardView());
    expect(res.headers.get('cache-control')).toContain('public');
  });

  it('is read through the shared cache under a versioned key', async () => {
    await createApiPricingRoutes().request('/', {}, {});
    expect(mocks.cached).toHaveBeenCalledWith(expect.anything(), API_PRICE_CARD_CACHE_KEY, expect.any(Function), { kvTtlSeconds: 3600 });
  });

  it('regression: the card publishes the default free-model per-key rpm, and the cache key moved with the shape', async () => {
    const card = await (await createApiPricingRoutes().request('/', {}, {})).json() as { freeModelKeyRpm: number };
    expect(card.freeModelKeyRpm).toBe(60);
    expect(API_PRICE_CARD_CACHE_KEY).toBe('pricing:api-card:v2');
  });
});
