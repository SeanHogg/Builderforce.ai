import { describe, it, expect, vi, beforeEach } from 'vitest';
import { Hono } from 'hono';
import type { HonoEnv } from '../../env';

const h = vi.hoisted(() => ({
  setUsageLimits: vi.fn(),
  audit: vi.fn(async () => undefined),
}));

vi.mock('../../application/shared/dbHandle', () => ({ requestDb: () => ({}) }));
vi.mock('../../application/admin/adminUserManagement', () => ({
  forceLogoutUser: vi.fn(),
  listAdminAccessSessions: vi.fn(),
  listTenantMembersForAdmin: vi.fn(),
  listUserWorkspaces: vi.fn(),
  setUserSuspended: vi.fn(),
  setUserUsageLimitsExempt: (...a: unknown[]) => h.setUsageLimits(...a),
  startAdminPasswordReset: vi.fn(),
}));
vi.mock('./adminRouteAudit', () => ({ adminActorId: () => 'admin-1', auditAdmin: (...a: unknown[]) => h.audit(...(a as [])) }));

import { createAdminUsersRoutes } from './adminRoutesUsers';

function app() {
  const root = new Hono<HonoEnv>();
  root.onError((err) => new Response(JSON.stringify({ error: err.message }), { status: 400 }));
  root.route('/', createAdminUsersRoutes());
  return root;
}

const put = (body: unknown, id = 'user-1') =>
  app().request(`/users/${id}/usage-limits`, {
    method: 'PUT',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  }, {} as HonoEnv['Bindings']);

describe('PUT /api/admin/users/:id/usage-limits', () => {
  beforeEach(() => {
    h.setUsageLimits.mockReset();
    h.audit.mockClear();
  });

  it.each([true, false, null])('stores exempt=%s, returns the effective verdict and audits it', async (exempt) => {
    h.setUsageLimits.mockResolvedValue({ usageLimitsExempt: exempt, limitsExempt: exempt === true });
    const res = await put({ exempt });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true, usageLimitsExempt: exempt, limitsExempt: exempt === true });
    expect(h.setUsageLimits).toHaveBeenCalledWith(expect.anything(), expect.anything(), 'user-1', exempt);
    expect(h.audit).toHaveBeenCalledWith(expect.anything(), 'USER_USAGE_LIMITS_CHANGED', {
      targetUserId: 'user-1',
      metadata: { exempt, limitsExempt: exempt === true },
    });
  });

  it('404s an unknown user without auditing', async () => {
    h.setUsageLimits.mockResolvedValue(null);
    const res = await put({ exempt: true }, 'ghost');
    expect(res.status).toBe(404);
    expect(h.audit).not.toHaveBeenCalled();
  });

  it('refuses a body without a boolean-or-null exempt', async () => {
    for (const body of [{}, { exempt: 'yes' }]) {
      const res = await put(body);
      expect(res.status).toBe(400);
    }
    expect(h.setUsageLimits).not.toHaveBeenCalled();
  });
});
