/**
 * Marketplace CAPABILITIES — `/api/capabilities` (PRD 33 §4.2 steps 3 and 7;
 * `REPLAY_PATHS.capabilityState`, `capabilityPacks`, `capabilityPackCheckout`).
 *
 *   GET  /:slug/state                                → CapabilityStateDto   any member
 *   GET  /session-replay/packs                       → ReplayPackDto[]      any member
 *   POST /session-replay/packs/:packId/checkout      → { checkoutUrl }      MANAGER + billing:manage
 *
 * The state read is deliberately NOT gated on the capability: it is how a surface
 * learns whether to show the install gate. Buying a pack is a billing act, so it is
 * gated like every other checkout (`requireRole(MANAGER)` + `BILLING_MANAGE`); an
 * unconfigured payment provider answers 503 (`ReplayCommerceError`, rendered by the
 * global handler through its `status`). A presentation adapter only.
 */
import { Hono } from 'hono';
import type { HonoEnv } from '../../env';
import type { DbHandle } from '../../application/shared/dbHandle';
import { TenantRole } from '../../domain/shared/types';
import { NotFoundError } from '../../domain/shared/errors';
import { PERMISSIONS } from '../../domain/permissions/permissionRegistry';
import { capabilityState } from '../../application/tenant/capabilityState';
import { listPrepaidPacks, startPrepaidPack } from '../../application/billing/prepaidPacks';
import { replayPackProduct } from '../../application/commerce/replayPackProduct';
import { authMiddleware, requireRole } from '../middleware/authMiddleware';
import { requirePermission } from '../middleware/requirePermission';
import { parseBody, z } from './requestBody';

const CheckoutBody = z.object({ returnUrl: z.string().trim().min(1) });

export function createCapabilityRoutes(db: DbHandle): Hono<HonoEnv> {
  const router = new Hono<HonoEnv>();

  // The pack ladder is public pricing (D4): the signed-out listing landing's
  // calculator reads it, so it is registered BEFORE the auth middleware.
  router.get('/session-replay/packs', async (c) => {
    const packs = await listPrepaidPacks(replayPackProduct, c.env, db);
    return c.json(packs.map((pack) => ({ id: pack.id, units: pack.units, amountCents: pack.amountCents })));
  });

  router.use('*', authMiddleware);

  router.get('/:slug/state', async (c) => {
    const slug = c.req.param('slug');
    const state = await capabilityState(c.env, db, {
      tenantId: c.get('tenantId') as number,
      userId: (c.get('userId') as string | undefined) ?? null,
      slug,
    });
    if (!state) throw new NotFoundError('Capability', slug);
    return c.json(state);
  });

  router.post(
    '/session-replay/packs/:packId/checkout',
    requireRole(TenantRole.MANAGER),
    requirePermission(PERMISSIONS.BILLING_MANAGE),
    async (c) => {
      const body = await parseBody(c, CheckoutBody);
      const started = await startPrepaidPack(db, c.env, replayPackProduct, {
        tenantId: c.get('tenantId') as number,
        userId: c.get('userId') as string,
        packId: c.req.param('packId'),
        appUrl: body.returnUrl,
        returnTo: body.returnUrl,
      });
      return c.json({ checkoutUrl: started.checkoutUrl });
    },
  );

  return router;
}
