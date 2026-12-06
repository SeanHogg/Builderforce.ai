/**
 * AI-credit routes — /api/credits
 *
 * The packs on sale, buying one (a hosted checkout) and completing it (the session is read
 * back from the processor and only then does the wallet gain credits). Same two-step shape
 * as every prepaid pack (`application/billing/prepaidPacks.ts`): an endpoint that took an
 * amount and a caller-supplied reference would be an endpoint that mints credit.
 *
 * Manager+ to buy: it is a purchase against the workspace.
 */
import { Hono } from 'hono';
import { authMiddleware, requireRole } from '../middleware/authMiddleware';
import { TenantRole } from '../../domain/shared/types';
import type { Env, HonoEnv } from '../../env';
import type { Db } from '../../infrastructure/database/connection';
import { completePrepaidPack, listPrepaidPacks, startPrepaidPack } from '../../application/billing/prepaidPacks';
import { creditPackProduct } from '../../application/credits/creditPackProduct';
import { creditBalance } from '../../application/credits/creditLedger';
import { parseBody, z, zNonEmptyString, zOptionalString } from './requestBody';

const StartPackBody = z.object({ packId: zNonEmptyString, billingEmail: zOptionalString });
const CompletePackBody = z.object({ sessionId: zNonEmptyString });

export function createCreditPackRoutes(db: Db): Hono<HonoEnv> {
  const router = new Hono<HonoEnv>();
  router.use('*', authMiddleware);

  router.get('/balance', async (c) =>
    c.json({ balance: await creditBalance(db, c.env as Env, c.get('tenantId') as number) }));

  router.get('/packs', async (c) => c.json({ packs: await listPrepaidPacks(creditPackProduct, c.env as Env, db) }));

  // A `PrepaidPackError` carries its own 4xx/503 `status`, which the global handler honours.
  router.post('/packs', requireRole(TenantRole.MANAGER), async (c) => {
    const body = await parseBody(c, StartPackBody);
    return c.json(await startPrepaidPack(db, c.env as Env, creditPackProduct, {
      tenantId: c.get('tenantId') as number,
      userId: c.get('userId') as string,
      packId: body.packId,
      billingEmail: body.billingEmail ?? null,
      appUrl: (c.env as Env).APP_URL ?? new URL(c.req.url).origin,
    }));
  });

  router.post('/packs/complete', requireRole(TenantRole.MANAGER), async (c) => {
    const body = await parseBody(c, CompletePackBody);
    return c.json(await completePrepaidPack(db, c.env as Env, creditPackProduct, {
      tenantId: c.get('tenantId') as number,
      checkoutSessionId: body.sessionId,
    }));
  });

  return router;
}
