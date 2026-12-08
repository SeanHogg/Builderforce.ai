import { describe, it, expect, vi, beforeEach } from 'vitest';
import type { Db } from '../../infrastructure/database/connection';
import type { Env } from '../../env';

const h = vi.hoisted(() => ({
  invalidateCached: vi.fn(async () => undefined),
  invalidateJwt: vi.fn(async () => undefined),
  invalidateFlag: vi.fn(async () => undefined),
}));
vi.mock('../../infrastructure/cache/readThroughCache', async (orig) => ({
  ...(await orig<typeof import('../../infrastructure/cache/readThroughCache')>()),
  invalidateCached: (...a: unknown[]) => h.invalidateCached(...(a as [])),
}));
vi.mock('../../infrastructure/auth/keyResolutionCache', async (orig) => ({
  ...(await orig<typeof import('../../infrastructure/auth/keyResolutionCache')>()),
  invalidateJwtMembershipCache: (...a: unknown[]) => h.invalidateJwt(...(a as [])),
}));
vi.mock('../../infrastructure/auth/usageLimitsExemptFlag', () => ({ invalidateUsageLimitsExemptFlag: (...a: unknown[]) => h.invalidateFlag(...(a as [])) }));
vi.mock('../llm/tenantTokenAvailability', () => ({ tenantLimitsExemptMemberCacheKey: (id: number) => `tenant:limits-exempt-member:${id}` }));

import { setUserUsageLimitsExempt } from './adminUserManagement';

/** update(...).set(...).where(...).returning(...) → the user row; select(...).from(...).where(...) → memberships. */
function fakeDb(user: { isSuperadmin: boolean } | null, tenantIds: number[]): { db: Db; set: ReturnType<typeof vi.fn> } {
  const set = vi.fn(() => ({ where: () => ({ returning: async () => (user ? [user] : []) }) }));
  const db = {
    update: () => ({ set }),
    select: () => ({ from: () => ({ where: async () => tenantIds.map((tenantId) => ({ tenantId })) }) }),
  } as unknown as Db;
  return { db, set };
}

const env = {} as Env;

describe('setUserUsageLimitsExempt', () => {
  beforeEach(() => { h.invalidateCached.mockClear(); h.invalidateJwt.mockClear(); h.invalidateFlag.mockClear(); });

  it('ENFORCING a superadmin stores false, answers not-exempt and strictly drops every cached verdict', async () => {
    const { db, set } = fakeDb({ isSuperadmin: true }, [4, 5]);
    expect(await setUserUsageLimitsExempt(db, env, 'owner', false)).toEqual({ usageLimitsExempt: false, limitsExempt: false });
    expect(set).toHaveBeenCalledWith(expect.objectContaining({ usageLimitsExempt: false }));
    expect(h.invalidateFlag).toHaveBeenCalledWith(env, 'owner');
    expect(h.invalidateJwt).toHaveBeenCalledWith(env, 4, 'owner', 'revoke');
    expect(h.invalidateJwt).toHaveBeenCalledWith(env, 5, 'owner', 'revoke');
    expect(h.invalidateCached).toHaveBeenCalledWith(env, 'tenant:limits-exempt-member:4');
    expect(h.invalidateCached).toHaveBeenCalledWith(env, 'tenant:limits-exempt-member:5');
  });

  it('clearing to the default (null) follows the superadmin flag', async () => {
    expect(await setUserUsageLimitsExempt(fakeDb({ isSuperadmin: true }, [4]).db, env, 'owner', null)).toEqual({ usageLimitsExempt: null, limitsExempt: true });
    expect(h.invalidateJwt).toHaveBeenCalledWith(env, 4, 'owner', 'grant');
    expect(await setUserUsageLimitsExempt(fakeDb({ isSuperadmin: false }, []).db, env, 'dev', null)).toEqual({ usageLimitsExempt: null, limitsExempt: false });
  });

  it('exempting an ordinary user grants it', async () => {
    expect(await setUserUsageLimitsExempt(fakeDb({ isSuperadmin: false }, [9]).db, env, 'friend', true)).toEqual({ usageLimitsExempt: true, limitsExempt: true });
  });

  it('is null for an unknown user and touches no cache', async () => {
    expect(await setUserUsageLimitsExempt(fakeDb(null, []).db, env, 'ghost', true)).toBeNull();
    expect(h.invalidateFlag).not.toHaveBeenCalled();
  });
});
