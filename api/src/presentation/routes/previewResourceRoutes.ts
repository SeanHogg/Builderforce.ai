import { Hono } from 'hono';
import { readResourceBudget } from '@builderforce/app-detect/manifest';
import { scopedPreviewResources } from '../../application/runtime/scopedPreviewResources';
import { TenantRole } from '../../domain/shared/types';
import type { HonoEnv } from '../../env';
import type { DbHandle } from '../../application/shared/dbHandle';
import { authMiddleware, requireRole } from '../middleware/authMiddleware';
import { parseBody, z, zPositiveInt } from './requestBody';
import { scope } from './requestScope';

const key = z.object({ projectId: zPositiveInt, leaseId: z.string().uuid(), ownerId: z.string().uuid() }).strict();
const admission = key.extend({ priorOwner: z.string().uuid().optional(), resourceBudget: z.unknown() }).strict();

export function createPreviewResourceRoutes(db: DbHandle) {
  const router = new Hono<HonoEnv>();
  router.use('*', authMiddleware, requireRole(TenantRole.DEVELOPER));
  router.post('/reserve', async (c) => {
    const body = await parseBody(c, admission);
    const { budget, issue } = readResourceBudget(body);
    if (!budget) return c.json({ error: issue ?? 'resourceBudget' }, 400);
    const result = await scopedPreviewResources(db, c.env, scope(c)).reserve(body, budget, body.priorOwner);
    if (!result) return c.json({ error: 'project not found' }, 404);
    if (result.outcome !== 'admitted') return c.json({ error: 'resourceBudget.' + result.outcome, tenantLimit: result.tenantLimit }, 409);
    return c.json({ validUntil: result.validUntil });
  });
  router.post('/release', async (c) => {
    const body = await parseBody(c, key);
    if (!await scopedPreviewResources(db, c.env, scope(c)).release(body)) return c.json({ error: 'project not found' }, 404);
    return c.json({ released: true });
  });
  return router;
}
