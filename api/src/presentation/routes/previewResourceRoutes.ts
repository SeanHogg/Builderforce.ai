import { Hono } from 'hono';
import { readResourceBudget } from '@builderforce/app-detect/manifest';
import { projectInCallerScope } from '../../application/security/runtimeShieldIncidents';
import { TenantRole } from '../../domain/shared/types';
import type { HonoEnv } from '../../env';
import type { Db } from '../../infrastructure/database/connection';
import { releasePreviewResources, reservePreviewResources } from '../../infrastructure/repositories/previewResourceLeases';
import { authMiddleware, requireRole } from '../middleware/authMiddleware';
import { parseBody, z, zPositiveInt } from './requestBody';
import { scope } from './requestScope';

const key = z.object({ projectId: zPositiveInt, leaseId: z.string().uuid(), ownerId: z.string().uuid() }).strict();
const admission = key.extend({ priorOwner: z.string().uuid().optional(), resourceBudget: z.unknown() }).strict();

export function createPreviewResourceRoutes(db: Db) {
  const router = new Hono<HonoEnv>();
  router.use('*', authMiddleware, requireRole(TenantRole.DEVELOPER));
  router.post('/reserve', async (c) => {
    const body = await parseBody(c, admission);
    const caller = scope(c);
    if (!await projectInCallerScope(c.env, db, caller, body.projectId)) return c.json({ error: 'project not found' }, 404);
    const { budget, issue } = readResourceBudget(body);
    if (!budget) return c.json({ error: issue ?? 'resourceBudget' }, 400);
    const result = await reservePreviewResources(db, { ...body, tenantId: caller.tenantId }, budget, body.priorOwner);
    if (result.outcome !== 'admitted') return c.json({ error: 'resourceBudget.' + result.outcome }, 409);
    return c.json({ validUntil: result.validUntil });
  });
  router.post('/release', async (c) => {
    const body = await parseBody(c, key);
    const caller = scope(c);
    if (!await projectInCallerScope(c.env, db, caller, body.projectId)) return c.json({ error: 'project not found' }, 404);
    await releasePreviewResources(db, { ...body, tenantId: caller.tenantId });
    return c.json({ released: true });
  });
  return router;
}
