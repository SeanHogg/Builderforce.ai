import { Hono } from 'hono';
import type { HonoEnv } from '../../env';
import { requestDb } from '../../application/shared/dbHandle';
import {
  forceLogoutUser,
  listAdminAccessSessions,
  listTenantMembersForAdmin,
  listUserWorkspaces,
  setUserSuspended,
  setUserUsageLimitsExempt,
  startAdminPasswordReset,
} from '../../application/admin/adminUserManagement';
import { loadUserEffectivePermissions, saveUserPermissionOverrides } from '../../application/admin/adminUserPermissions';
import { background } from '../middleware/background';
import { parseBody } from './requestBody';
import { UserPermissionOverridesBody, UserStatusBody, UserUsageLimitsBody } from './adminRoutes.schemas';
import { adminActorId, auditAdmin } from './adminRouteAudit';

/** Per-user superadmin actions (sessions, password, status, usage limits, permissions) and read views of one user. */
export function createAdminUsersRoutes(): Hono<HonoEnv> {
  const router = new Hono<HonoEnv>();

  // GET /api/admin/tenants/:id/members
  router.get('/tenants/:id/members', async (c) => {
    const tenantId = Number(c.req.param('id'));
    if (!tenantId) return c.json({ error: 'Invalid tenant id' }, 400);
    return c.json({ members: await listTenantMembersForAdmin(requestDb(c), tenantId) });
  });

  // POST /api/admin/users/:id/force-logout — increment session_version + revoke all tokens
  router.post('/users/:id/force-logout', async (c) => {
    const targetId = c.req.param('id');
    await forceLogoutUser(requestDb(c), c.env, targetId);
    await auditAdmin(c, 'USER_SESSIONS_REVOKED', {
      targetUserId: targetId,
      metadata: { method: 'force_logout' },
    });
    return c.json({ ok: true });
  });

  // POST /api/admin/users/:id/reset-password — send password reset email
  router.post('/users/:id/reset-password', async (c) => {
    const targetId = c.req.param('id');
    const reset = await startAdminPasswordReset(requestDb(c), c.env, targetId);
    if (!reset) return c.json({ error: 'User not found' }, 404);
    background(c, reset.delivery, 'admin.passwordResetEmail');

    await auditAdmin(c, 'USER_PASSWORD_RESET_FORCED', {
      targetUserId: targetId,
      metadata: { email: reset.email },
    });
    return c.json({ ok: true, email: reset.email });
  });

  // PUT /api/admin/users/:id/status — activate / suspend
  router.put('/users/:id/status', async (c) => {
    const targetId = c.req.param('id');
    const body = await parseBody(c, UserStatusBody);
    await setUserSuspended(requestDb(c), c.env, targetId, body.suspended);
    await auditAdmin(c, 'USER_STATUS_CHANGED', {
      targetUserId: targetId,
      metadata: { suspended: body.suspended },
    });
    return c.json({ ok: true });
  });

  // PUT /api/admin/users/:id/usage-limits — exempt / enforce / default (null) plan usage limits
  router.put('/users/:id/usage-limits', async (c) => {
    const targetId = c.req.param('id');
    const { exempt } = await parseBody(c, UserUsageLimitsBody);
    const state = await setUserUsageLimitsExempt(requestDb(c), c.env, targetId, exempt);
    if (!state) return c.json({ error: 'User not found' }, 404);
    await auditAdmin(c, 'USER_USAGE_LIMITS_CHANGED', {
      targetUserId: targetId,
      metadata: { exempt, limitsExempt: state.limitsExempt },
    });
    return c.json({ ok: true, ...state });
  });

  // PUT /api/admin/users/:id/permissions — grant/revoke per-user permissions
  router.put('/users/:id/permissions', async (c) => {
    const targetId = c.req.param('id');
    const { tenantId, overrides } = await parseBody(c, UserPermissionOverridesBody);
    if (!tenantId || !Array.isArray(overrides)) {
      return c.json({ error: 'tenantId and overrides array required' }, 400);
    }
    await saveUserPermissionOverrides(requestDb(c), c.env, {
      tenantId, userId: targetId, overrides, actorId: adminActorId(c),
    });
    await auditAdmin(c, 'USER_PERMISSION_OVERRIDE', {
      targetUserId: targetId,
      tenantId,
      metadata: { overrides },
    });
    return c.json({ ok: true });
  });

  // GET /api/admin/users/:id/effective-permissions — resolved permissions for user in tenant
  router.get('/users/:id/effective-permissions', async (c) => {
    const targetId = c.req.param('id');
    const tenantId = parseInt(c.req.query('tenantId') ?? '0', 10);
    if (!tenantId) return c.json({ error: 'tenantId query param required' }, 400);

    const resolved = await loadUserEffectivePermissions(requestDb(c), tenantId, targetId);
    if (!resolved) return c.json({ error: 'User is not a member of this tenant' }, 404);

    return c.json({
      userId: targetId,
      tenantId,
      role: resolved.role,
      permissions: resolved.effective,
      rolePermissions: resolved.rolePermissions,
      modulePermissions: resolved.modulePermissions,
      userGrants: resolved.userGrants,
      userRevocations: resolved.userRevocations,
      // Keep the original field during the rolling-deploy window for any older
      // clients that consumed the route before its response contract was fixed.
      effectivePermissions: resolved.effective,
    });
  });

  // GET /api/admin/users/:id/workspaces — workspace memberships for a user (tenantId, name, slug, role)
  router.get('/users/:id/workspaces', async (c) =>
    c.json({ workspaces: await listUserWorkspaces(requestDb(c), c.req.param('id')) }));

  // GET /api/admin/users/:id/admin-access — impersonation sessions targeting this user (for target transparency)
  router.get('/users/:id/admin-access', async (c) =>
    c.json({ sessions: await listAdminAccessSessions(requestDb(c), c.req.param('id')) }));

  return router;
}
