import { Hono } from 'hono';
import type { HonoEnv } from '../../env';
import { requestDb } from '../../application/shared/dbHandle';
import {
  createDiscountCode,
  discountCodeUpdates,
  listDiscountCodes,
  updateDiscountCode,
} from '../../application/admin/adminDiscountCodes';
import { adminActorId, auditAdminNoIp } from './adminRouteAudit';
import { parseOptionalBody } from './requestBody';
import { DiscountCodeCreateBody, DiscountCodePatchBody } from './adminRoutes.schemas';

// The field rules live with the use case; re-exported for the callers that read them from here.
export { discountCodeError, discountDurationError, discountPercentError } from '../../application/admin/adminDiscountCodes';

/** Discount codes — SuperAdmin-authored signup/checkout offers. */
export function createAdminDiscountCodeRoutes(): Hono<HonoEnv> {
  const router = new Hono<HonoEnv>();

  router.get('/discount-codes', async (c) => c.json({ discountCodes: await listDiscountCodes(requestDb(c)) }));

  router.post('/discount-codes', async (c) => {
    const body = await parseOptionalBody(c, DiscountCodeCreateBody);
    const result = await createDiscountCode(requestDb(c), body, adminActorId(c));
    if ('error' in result) return c.json({ error: result.error }, result.status);
    await auditAdminNoIp(c, 'DISCOUNT_CODE_CREATED', {
      metadata: { discountCodeId: result.discountCode.id, code: result.discountCode.code },
    });
    return c.json({ discountCode: result.discountCode }, 201);
  });

  router.patch('/discount-codes/:id', async (c) => {
    const body = await parseOptionalBody(c, DiscountCodePatchBody);
    const patch = discountCodeUpdates(body);
    if ('error' in patch) return c.json({ error: patch.error }, 400);
    const updated = await updateDiscountCode(requestDb(c), c.req.param('id'), patch.updates);
    if (!updated) return c.json({ error: 'Discount code not found' }, 404);
    await auditAdminNoIp(c, 'DISCOUNT_CODE_UPDATED', {
      metadata: { discountCodeId: updated.id, code: updated.code },
    });
    return c.json({ discountCode: updated });
  });

  return router;
}
