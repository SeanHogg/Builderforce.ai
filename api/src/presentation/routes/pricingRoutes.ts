/**
 * GET /api/pricing — the public pricing contract: prices from the published document, limits
 * from the plan table, credit examples from the debit's own rule. No auth; cacheable at the edge.
 */
import { Hono } from 'hono';
import type { Env, HonoEnv } from '../../env';
import type { Db } from '../../infrastructure/database/connection';
import { getPricingContract } from '../../application/pricing/pricingContract';

export function createPricingRoutes(db: Db): Hono<HonoEnv> {
  const router = new Hono<HonoEnv>();
  router.get('/', async (c) => {
    const contract = await getPricingContract(db, c.env as Env | undefined);
    const etag = `W/"pricing-contract-${contract.effectiveFrom}"`;
    if (c.req.header('if-none-match') === etag) return c.body(null, 304);
    c.header('Cache-Control', 'public, max-age=300, stale-while-revalidate=86400');
    c.header('ETag', etag);
    return c.json(contract);
  });
  return router;
}
