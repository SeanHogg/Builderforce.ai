/**
 * Security review H1 + M2: WHO a `bfk_*` key runs as when its creator is not a member of the
 * acting workspace. A key never carries platform superadmin authority of its own.
 *   - no recorded creator (never recorded, or deleted: the FK is `on delete set null`) → VIEWER;
 *   - an admin-issued key (marked at mint; creator is a live superadmin, not a member) → DEVELOPER, never superadmin;
 *   - any other non-member creator → refused.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { TenantRole } from '../../domain/shared/types';
import { mayRunBuiltinTool } from './builtinToolAuthority';

const mocks = vi.hoisted(() => ({
  resolveKeyCached: vi.fn(),
  resolveKeyActingTenant: vi.fn(),
  resolveAdminIssuer: vi.fn(),
}));

vi.mock('./gatewayActingWorkspace', () => ({
  WORKSPACE_HEADER: 'x-builderforce-workspace',
  resolveEditorKeySession: vi.fn(),
  resolveMembership: vi.fn(),
  resolveKeyActingTenant: mocks.resolveKeyActingTenant,
  resolveAdminIssuer: mocks.resolveAdminIssuer,
}));
vi.mock('./gatewayBearerPreAuth', () => ({ resolveBearerTenantId: vi.fn(), resolveBearerKeyLimit: vi.fn() }));
vi.mock('../tenant/tenantPlanSnapshot', () => ({ resolveTenantPlan: vi.fn(async () => ({})) }));
vi.mock('../../infrastructure/database/connection', () => ({ buildDatabase: () => ({}) }));
vi.mock('../../infrastructure/auth/keyResolutionCache', () => ({ resolveKeyCached: mocks.resolveKeyCached }));
vi.mock('./tenantApiKeyService', async (orig) => ({
  ...(await orig<typeof import('./tenantApiKeyService')>()),
  touchTenantApiKey: vi.fn(async () => {}),
}));

import { requireTenantAccess } from './gatewayAccess';

function ctx() {
  return {
    env: { JWT_SECRET: 'test-secret' },
    req: { header: (n: string) => (n === 'Authorization' ? 'Bearer bfk_actor_test' : undefined) },
    executionCtx: { waitUntil: () => undefined },
    get: () => ({}),
    set: () => undefined,
  } as never;
}

function keyEnvelope(over: Record<string, unknown> = {}) {
  return {
    ok: true,
    payload: { id: 'kid', tenantId: 42, allowedOrigins: null, scopes: null, createdByUserId: null, client: null, ...over },
  };
}

beforeEach(() => {
  mocks.resolveKeyCached.mockReset();
  mocks.resolveKeyActingTenant.mockReset();
  mocks.resolveAdminIssuer.mockReset();
});

describe('requireTenantAccess — a bfk_* key whose creator is not a member', () => {
  it('regression: a key with no creator (nulled by the creator\'s deletion) runs as a read-only VIEWER, never DEVELOPER', async () => {
    // A stale envelope may still carry the old cached superadmin flag; it must not be honoured.
    mocks.resolveKeyCached.mockResolvedValue(keyEnvelope({ createdByUserId: null, isSuperadmin: true }));
    mocks.resolveKeyActingTenant.mockResolvedValue({ tenantId: 42, membership: null });

    const access = await requireTenantAccess(ctx());

    expect(access.role).toBe(TenantRole.VIEWER);
    expect(access.userId).toBeNull();
    expect(access.isSuperadmin).toBe(false);
    expect(access.limitsExempt).toBe(false);
    expect(mocks.resolveAdminIssuer).not.toHaveBeenCalled();
    // Read-only: the dispatch gate refuses a mutating tool for this role and admits a read.
    expect(mayRunBuiltinTool('projects.create', true, access.role)).toBe(false);
    expect(mayRunBuiltinTool('projects.list', false, access.role)).toBe(true);
  });

  it('regression: an admin-issued key (creator is a live superadmin, not a member) runs as DEVELOPER and is NOT superadmin', async () => {
    mocks.resolveKeyCached.mockResolvedValue(keyEnvelope({ createdByUserId: 'admin-1', adminIssued: true, isSuperadmin: true }));
    mocks.resolveKeyActingTenant.mockResolvedValue({ tenantId: 42, membership: null });
    mocks.resolveAdminIssuer.mockResolvedValue({ limitsExempt: true });

    const access = await requireTenantAccess(ctx());

    expect(mocks.resolveAdminIssuer).toHaveBeenCalledWith(expect.anything(), { createdByUserId: 'admin-1', adminIssued: true });
    expect(access.role).toBe(TenantRole.DEVELOPER);
    expect(access.isSuperadmin).toBe(false);
    // No user id: nothing downstream can re-read the admin's flag through this key.
    expect(access.userId).toBeNull();
    expect(access.tenantId).toBe(42);
  });

  it('regression: a non-member creator who is not a live superadmin is refused', async () => {
    mocks.resolveKeyCached.mockResolvedValue(keyEnvelope({ createdByUserId: 'user-gone' }));
    mocks.resolveKeyActingTenant.mockResolvedValue({ tenantId: 42, membership: null });
    mocks.resolveAdminIssuer.mockResolvedValue(null);

    await expect(requireTenantAccess(ctx())).rejects.toThrow(/no longer an active member/);
  });

  it('regression: a key with no admin-console marker hands the issuer check adminIssued: false (a stale envelope cannot claim it)', async () => {
    mocks.resolveKeyCached.mockResolvedValue(keyEnvelope({ createdByUserId: 'removed-admin' }));
    mocks.resolveKeyActingTenant.mockResolvedValue({ tenantId: 42, membership: null });
    mocks.resolveAdminIssuer.mockResolvedValue(null);

    await expect(requireTenantAccess(ctx())).rejects.toThrow(/no longer an active member/);
    expect(mocks.resolveAdminIssuer).toHaveBeenCalledWith(expect.anything(), { createdByUserId: 'removed-admin', adminIssued: false });
  });

  it('a member creator runs as that member with their live flags', async () => {
    mocks.resolveKeyCached.mockResolvedValue(keyEnvelope({ createdByUserId: 'user-owner' }));
    mocks.resolveKeyActingTenant.mockResolvedValue({
      tenantId: 42,
      membership: { role: TenantRole.OWNER, isSuperadmin: false, limitsExempt: false },
    });

    const access = await requireTenantAccess(ctx());

    expect(access.role).toBe(TenantRole.OWNER);
    expect(access.userId).toBe('user-owner');
    expect(access.isSuperadmin).toBe(false);
    expect(mocks.resolveAdminIssuer).not.toHaveBeenCalled();
  });
});
