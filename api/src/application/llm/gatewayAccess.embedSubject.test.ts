/**
 * The JWT branch of requireTenantAccess exempts only machine subjects (`agentHost:*`) from
 * the membership check. The retired `embed:` prefix is an ordinary user subject now, so a
 * token carrying one with no tenant membership is refused.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { signJwt } from '../../infrastructure/auth/JwtService';

const mocks = vi.hoisted(() => ({
  resolveMembership: vi.fn(),
}));

vi.mock('./gatewayActingWorkspace', () => ({
  WORKSPACE_HEADER: 'x-builderforce-workspace',
  resolveEditorKeySession: vi.fn(),
  resolveKeyActingTenant: vi.fn(),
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

describe('requireTenantAccess JWT branch', () => {
  it('regression: an embed: subject with no membership is refused as not an active member', async () => {
    mocks.resolveMembership.mockResolvedValue(null);
    const token = await signJwt({ sub: 'embed:k1', tid: 7, role: 'developer' } as never, SECRET);
    await expect(requireTenantAccess(ctx(token))).rejects.toThrow('User is not an active member of this tenant');
    expect(mocks.resolveMembership).toHaveBeenCalledWith(expect.anything(), 7, 'embed:k1');
  });

  it('still skips the membership read for an agentHost: machine subject', async () => {
    const token = await signJwt({ sub: 'agentHost:5', tid: 7, role: 'developer' } as never, SECRET);
    const access = await requireTenantAccess(ctx(token));
    expect(access.userId).toBeNull();
    expect(mocks.resolveMembership).not.toHaveBeenCalled();
  });
});

describe('requireTenantAccess service accounts (AUTH-G025)', () => {
  it('regression: a service-seat member (the QA agent) is refused LLM spend', async () => {
    mocks.resolveMembership.mockResolvedValue({ isSuperadmin: false, limitsExempt: false, role: 'viewer', isService: true });
    const token = await signJwt({ sub: 'qa-agent', tid: 7, role: 'viewer' } as never, SECRET);
    await expect(requireTenantAccess(ctx(token))).rejects.toThrow('Service accounts cannot use the LLM gateway');
  });

  it('an ordinary member is unaffected', async () => {
    mocks.resolveMembership.mockResolvedValue({ isSuperadmin: false, limitsExempt: false, role: 'viewer' });
    const token = await signJwt({ sub: 'u1', tid: 7, role: 'viewer' } as never, SECRET);
    await expect(requireTenantAccess(ctx(token))).resolves.toMatchObject({ userId: 'u1', tenantId: 7 });
  });
});
