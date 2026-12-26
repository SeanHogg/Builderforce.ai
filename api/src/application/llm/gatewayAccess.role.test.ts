/**
 * The JWT branch of requireTenantAccess runs the caller as the LOWER of the token's role claim
 * and the membership row read live, exactly as `authMiddleware` does, so a demotion takes effect
 * on the next gateway call instead of when the token expires.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { signJwt } from '../../infrastructure/auth/JwtService';
import { TenantRole } from '../../domain/shared/types';

const mocks = vi.hoisted(() => ({
  resolveMembership: vi.fn(),
}));

vi.mock('./gatewayActingWorkspace', () => ({
  WORKSPACE_HEADER: 'x-builderforce-workspace',
  resolveEditorKeySession: vi.fn(),
  resolveKeyActingTenant: vi.fn(),
  resolveAdminIssuer: vi.fn(),
  resolveMembership: mocks.resolveMembership,
}));
vi.mock('./gatewaySession', () => ({ assertLiveSession: async () => undefined }));
vi.mock('./gatewayBearerPreAuth', () => ({ resolveBearerTenantId: vi.fn(), resolveBearerKeyLimit: vi.fn() }));
vi.mock('../tenant/tenantPlanSnapshot', () => ({ resolveTenantPlan: vi.fn(async () => ({})) }));
vi.mock('../../infrastructure/database/connection', () => ({ buildDatabase: () => ({}) }));

import { requireTenantAccess } from './gatewayAccess';

const SECRET = 'test-secret';

function ctx(token: string) {
  return {
    env: { JWT_SECRET: SECRET },
    get: () => ({}),
    req: { header: (n: string) => (n === 'Authorization' ? `Bearer ${token}` : undefined), query: () => undefined },
  } as never;
}

beforeEach(() => {
  mocks.resolveMembership.mockReset();
});

describe('requireTenantAccess JWT role', () => {
  it('regression: a demoted membership (VIEWER) with a DEVELOPER token runs as VIEWER', async () => {
    mocks.resolveMembership.mockResolvedValue({ isSuperadmin: false, limitsExempt: false, role: TenantRole.VIEWER });
    const token = await signJwt({ sub: 'u1', tid: 7, role: TenantRole.DEVELOPER } as never, SECRET);
    const access = await requireTenantAccess(ctx(token));
    expect(access.role).toBe(TenantRole.VIEWER);
  });

  it('regression: a promotion never elevates an already-issued token', async () => {
    mocks.resolveMembership.mockResolvedValue({ isSuperadmin: false, limitsExempt: false, role: TenantRole.OWNER });
    const token = await signJwt({ sub: 'u1', tid: 7, role: TenantRole.DEVELOPER } as never, SECRET);
    const access = await requireTenantAccess(ctx(token));
    expect(access.role).toBe(TenantRole.DEVELOPER);
  });

  it('regression: a member whose stored role is null/unparseable runs as VIEWER, not the token\'s claim', async () => {
    mocks.resolveMembership.mockResolvedValue({ isSuperadmin: false, limitsExempt: false, role: null });
    const token = await signJwt({ sub: 'u1', tid: 7, role: TenantRole.OWNER } as never, SECRET);
    const access = await requireTenantAccess(ctx(token));
    expect(access.role).toBe(TenantRole.VIEWER);
  });

  it('keeps the token role for a machine subject, which has no membership row', async () => {
    const token = await signJwt({ sub: 'agentHost:5', tid: 7, role: TenantRole.DEVELOPER } as never, SECRET);
    const access = await requireTenantAccess(ctx(token));
    expect(access.role).toBe(TenantRole.DEVELOPER);
  });
});
