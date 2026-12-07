/**
 * GET /api/pricing/api — the public API price card, as data.
 *
 * The same `apiPriceCardView` the debit's constants produce, so the pricing page's API tab and
 * the docs can never quote a number the ledger does not charge. Public (no auth), read through
 * the shared cache and cacheable at the edge: the card changes only with a deploy.
 */
import { Hono } from 'hono';
import type { HonoEnv } from '../../env';
import { API_PRICE_CARD_CACHE_KEY, readApiPriceCard } from '../../application/pricing/apiPriceCardCache';

export { API_PRICE_CARD_CACHE_KEY };

export function createApiPricingRoutes(): Hono<HonoEnv> {
  const router = new Hono<HonoEnv>();
  router.get('/', async (c) => {
    const card = await readApiPriceCard(c.env);
    c.header('Cache-Control', 'public, max-age=300, stale-while-revalidate=86400');
    return c.json(card);
  });
  return router;
}
