/**
 * Superadmin access-control routes — /api/admin/{audit-log,permissions,tenants/:tenantId/api-keys}.
 * Modules and member grants live in ./adminRoutesAccessModules. The parent applies
 * superAdminMiddleware before mounting this router.
 */
import { Hono } from 'hono';
import type { HonoEnv } from '../../env';
import { isTenantRole } from '../../domain/shared/types';
import { requestDb } from '../../application/shared/dbHandle';
import { adminAuditFilterFrom, listAdminAuditLog } from '../../application/audit/adminAuditLog';
import { loadPermissionMatrix } from '../../application/admin/permissionMatrix';
import { adminAuditLogExportSource, permissionMatrixExportSource } from '../../application/admin/adminExportSources';
import { ALL_PERMISSIONS, ENFORCED_PERMISSIONS } from '../../domain/permissions/permissionRegistry';
import { invalidateRolePermissions, permissionsForRole } from '../../application/rbac/effectivePermissions';
import { upsertRolePermissionOverrides } from '../../application/admin/adminRolePermissions';
import { limitParam, offsetParam } from '../../domain/shared/boundedInt';
import { exportSourceHandler } from './exportSourceRoute';
import { parseBody } from './requestBody';
import { RolePermissionMatrixBody } from './adminRoutes.schemas';
import { createPlatformTenantApiKeyRoutes } from './tenantApiKeyRoutes';
import { adminActorId, auditAdmin } from './adminRouteAudit';

export function createAdminAccessRoutes(): Hono<HonoEnv> {
  const router = new Hono<HonoEnv>();

  // Paginated, filterable audit log.
  router.get('/audit-log', async (c) => {
    // The ONE operator-audit read, shared with the CSV download below.
    const entries = await listAdminAuditLog(requestDb(c), adminAuditFilterFrom((name) => c.req.query(name)), {
      limit: limitParam(c.req.query('limit'), 50, 200),
      offset: offsetParam(c.req.query('offset')),
    });
    return c.json({ entries });
  });

  // Full permission registry.
  router.get('/permissions', async (c) => c.json({ permissions: ALL_PERMISSIONS }));

  // Current effective role x permission matrix.
  router.get('/permissions/matrix', async (c) => {
    const { roles, permissions, matrix, overrides } = await loadPermissionMatrix(requestDb(c));
    return c.json({
      roles,
      permissions,
      matrix,
      // Which rows are backed by a real request-time gate. Without this the
      // screen implied every override took effect; most are still advisory
      // because the route is gated by the role ladder alone.
      enforced: [...ENFORCED_PERMISSIONS],
      overrides: overrides.map((o) => ({ tenantId: null, role: o.role, permission: o.permission, granted: o.granted })),
    });
  });

  // Update permission overrides for a role.
  router.put('/permissions/roles/:role', async (c) => {
    const db = requestDb(c);
    const role = c.req.param('role');
    if (!isTenantRole(role)) {
      return c.json({ error: 'Invalid role' }, 400);
    }
    const body = await parseBody(c, RolePermissionMatrixBody);
    if (!Array.isArray(body.overrides)) return c.json({ error: 'overrides array required' }, 400);

    await upsertRolePermissionOverrides(db, { role, overrides: body.overrides, actorId: adminActorId(c) });

    await auditAdmin(c, 'ROLE_PERMISSION_CHANGED', { metadata: { role, overrides: body.overrides } });

    // The gate resolves this set from cache on every request — a matrix edit
    // that skipped this would keep applying the OLD permissions until the TTL.
    await invalidateRolePermissions(c.env, role);

    return c.json({ role, permissions: await permissionsForRole(db, role) });
  });

  // Registered export sources (csv | xlsx | json; also at
  // /api/exports/sources/admin.permission-matrix and admin.audit-log).
  router.get('/permissions/matrix/export', exportSourceHandler(permissionMatrixExportSource));
  router.get('/audit-log/export', exportSourceHandler(adminAuditLogExportSource));

  // Tenant API keys (bfk_*) — superadmin mint-on-behalf for any tenant. The SAME
  // router as the owner's /api/tenants/:tenantId/api-keys, in its platform-admin
  // scope (authorized by the superadmin gate in the parent).
  router.route('/tenants/:tenantId/api-keys', createPlatformTenantApiKeyRoutes());

  return router;
}
