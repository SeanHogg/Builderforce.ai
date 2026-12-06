/**
 * GET /api/pricing/api — the public API price card, as data.
 *
 * The same `apiPriceCardView` the debit's constants produce, so the pricing page's API tab and
 * the docs can never quote a number the ledger does not charge. Public (no auth), read through
 * the shared cache and cacheable at the edge: the card changes only with a deploy.
 */
import { Hono } from 'hono';
import type { HonoEnv } from '../../env';
import { apiPriceCardView } from '../../application/pricing/apiPriceCard';
import { getOrSetCached } from '../../infrastructure/cache/readThroughCache';

/** Bump when the card's SHAPE changes, so a stale cached copy is never served to a new reader. */
export const API_PRICE_CARD_CACHE_KEY = 'pricing:api-card:v2';

export function createApiPricingRoutes(): Hono<HonoEnv> {
  const router = new Hono<HonoEnv>();
  router.get('/', async (c) => {
    const card = await getOrSetCached(c.env, API_PRICE_CARD_CACHE_KEY, async () => apiPriceCardView(), { kvTtlSeconds: 3600 });
    c.header('Cache-Control', 'public, max-age=300, stale-while-revalidate=86400');
    return c.json(card);
  });
  return router;
}
