/**
 * Superadmin module routes — /api/admin/modules plus per-member module grants
 * and role override under /tenants/:tenantId/members/:userId.
 */
import { Hono, type Context } from 'hono';
import type { HonoEnv } from '../../env';
import { isTenantRole } from '../../domain/shared/types';
import { requestDb } from '../../application/shared/dbHandle';
import { changeMemberRole } from '../../application/tenant/memberRoleChange';
import {
  assignMemberModule,
  createPlatformModule,
  deletePlatformModule,
  listPlatformModules,
  moduleView,
  patchPlatformModule,
  removeMemberModule,
} from '../../application/admin/adminModules';
import { getClientIp } from '../middleware/requestClaims';
import { parseBody } from './requestBody';
import { MemberRoleBody, ModuleAssignBody, ModuleCreateBody, ModulePatchBody } from './adminRoutes.schemas';
import { adminActorId, auditAdminNoIp } from './adminRouteAudit';

/** The `:tenantId` / `:userId` of a member-scoped route. */
function memberScope(c: Context<HonoEnv>): { tenantId: number; userId: string } {
  return { tenantId: parseInt(c.req.param('tenantId')!, 10), userId: c.req.param('userId')! };
}

export function createAdminAccessModulesRoutes(): Hono<HonoEnv> {
  const router = new Hono<HonoEnv>();

  router.get('/modules', async (c) => c.json({ modules: await listPlatformModules(requestDb(c)) }));

  router.post('/modules', async (c) => {
    const body = await parseBody(c, ModuleCreateBody);
    if (!body.name?.trim()) return c.json({ error: 'name is required' }, 400);
    const mod = await createPlatformModule(requestDb(c), { ...body, name: body.name }, adminActorId(c));
    await auditAdminNoIp(c, 'MODULE_ASSIGNED', { metadata: { moduleId: mod.id, name: mod.name } });
    return c.json({ module: moduleView(mod) }, 201);
  });

  router.patch('/modules/:id', async (c) => {
    const id = c.req.param('id');
    const body = await parseBody(c, ModulePatchBody);
    const mod = await patchPlatformModule(requestDb(c), id, body);
    if (!mod) return c.json({ error: 'Module not found' }, 404);
    return c.json({ module: moduleView(mod) });
  });

  router.delete('/modules/:id', async (c) => {
    const id = c.req.param('id');
    const result = await deletePlatformModule(requestDb(c), id);
    if (!result.ok) {
      return result.reason === 'builtin'
        ? c.json({ error: 'Cannot delete a built-in module' }, 403)
        : c.json({ error: 'Module not found' }, 404);
    }
    await auditAdminNoIp(c, 'MODULE_REMOVED', { metadata: { moduleId: id, name: result.name } });
    return c.json({ ok: true });
  });

  // Assign a module to a member.
  router.post('/tenants/:tenantId/members/:userId/modules', async (c) => {
    const { tenantId, userId } = memberScope(c);
    const body = await parseBody(c, ModuleAssignBody);
    if (!body.moduleId) return c.json({ error: 'moduleId is required' }, 400);
    await assignMemberModule(requestDb(c), c.env, { tenantId, userId, moduleId: body.moduleId, grantedBy: adminActorId(c) });
    await auditAdminNoIp(c, 'MODULE_ASSIGNED', { targetUserId: userId, tenantId, metadata: { moduleId: body.moduleId } });
    return c.json({ ok: true });
  });

  router.delete('/tenants/:tenantId/members/:userId/modules/:moduleId', async (c) => {
    const { tenantId, userId } = memberScope(c);
    const moduleId = c.req.param('moduleId');
    await removeMemberModule(requestDb(c), c.env, { tenantId, userId, moduleId });
    await auditAdminNoIp(c, 'MODULE_REMOVED', { targetUserId: userId, tenantId, metadata: { moduleId } });
    return c.json({ ok: true });
  });

  // Override a member's role (cross-tenant, past the member rules, audited).
  router.patch('/tenants/:tenantId/members/:userId/role', async (c) => {
    const { tenantId, userId } = memberScope(c);
    const body = await parseBody(c, MemberRoleBody);
    const nextRole = body.role;
    const callerIp = getClientIp(c);
    if (!isTenantRole(nextRole)) return c.json({ error: 'Invalid role' }, 400);
    // Same use case as the workspace manager's role change, in the platform-admin scope.
    const result = await changeMemberRole(requestDb(c), c.env, { kind: 'platform_admin', ipAddress: callerIp }, {
      tenantId, actorUserId: adminActorId(c), targetUserId: userId, role: nextRole,
    });
    if (!result.ok) return c.json({ error: 'Member not found in tenant' }, 404);
    return c.json({ ok: true });
  });

  return router;
}
