/** The JWT door of the gateway refuses a person whose session was ended, and asks nothing about a machine. */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { signJwt } from '../../infrastructure/auth/JwtService';
import { TenantRole } from '../../domain/shared/types';
import { TenantAccessError } from './gatewayAccessTypes';

const live = vi.hoisted(() => vi.fn(async (..._args: unknown[]): Promise<void> => undefined));
vi.mock('./gatewaySession', () => ({ assertLiveSession: live }));
vi.mock('./gatewayActingWorkspace', () => ({
  WORKSPACE_HEADER: 'x-builderforce-workspace', resolveEditorKeySession: vi.fn(), resolveKeyActingTenant: vi.fn(), resolveAdminIssuer: vi.fn(),
  resolveMembership: async () => ({ isSuperadmin: false, limitsExempt: false, role: TenantRole.DEVELOPER }),
}));
vi.mock('./gatewayBearerPreAuth', () => ({ resolveBearerTenantId: vi.fn(), resolveBearerKeyLimit: vi.fn() }));
vi.mock('../tenant/tenantPlanSnapshot', () => ({ resolveTenantPlan: vi.fn(async () => ({})) }));
vi.mock('../../infrastructure/database/connection', () => ({ buildDatabase: () => ({}) }));

import { requireTenantAccess } from './gatewayAccess';

const env = { JWT_SECRET: 'test-secret' };
const access = async (claims: Record<string, unknown>) => {
  const token = await signJwt({ tid: 7, role: TenantRole.DEVELOPER, ...claims } as never, env.JWT_SECRET);
  return requireTenantAccess({ env, get: () => ({}), req: { header: (n: string) => (n === 'Authorization' ? `Bearer ${token}` : undefined) } } as never);
};
beforeEach(() => { live.mockReset(); live.mockResolvedValue(undefined); });

describe('requireTenantAccess: the session behind a JWT', () => {
  it('regression: a token whose session was ended is refused', async () => {
    live.mockRejectedValue(new TenantAccessError(401, 'session_revoked', 'Token has been revoked or expired'));
    await expect(access({ sub: 'u1' })).rejects.toMatchObject({ status: 401, code: 'session_revoked' });
  });

  it('asks about this token and the key it came from', async () => {
    expect(await access({ sub: 'u1', jti: 't1', kid: 'k1' })).toMatchObject({ userId: 'u1', tenantId: 7 });
    expect(live).toHaveBeenCalledWith(env, expect.anything(), expect.objectContaining({ sub: 'u1', jti: 't1', kid: 'k1' }));
  });

  it('asks nothing about a machine, which has no session', async () => {
    await access({ sub: 'agentHost:5' });
    expect(live).not.toHaveBeenCalled();
  });
});
