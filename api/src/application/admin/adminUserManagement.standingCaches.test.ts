/**
 * Security review MED-2 + LOW-1 (and the SEC-G022 follow-up): every writer of a user's standing
 * drops the caches that hold it.
 *   - `setUserSuspended` revokes sessions FIRST, then drops the user's membership entry in each
 *     workspace (a suspended user has no membership) and their superadmin standing — the flag and
 *     the admin-issuer verdict — strictly on suspend; every drop is attempted and the first failure
 *     surfaces;
 *   - `setUserUsageLimitsExempt` drops the admin-issuer verdict too (it carries `limitsExempt`).
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeDb } from '../../../test/fakeDb';
import type { Db } from '../../infrastructure/database/connection';
import type { Env } from '../../env';

const h = vi.hoisted(() => ({
  order: [] as string[],
  invalidateCached: vi.fn(async (..._a: unknown[]) => undefined),
  invalidateJwt: vi.fn(async (..._a: unknown[]) => undefined),
  revokeSessionTokens: vi.fn(async (..._a: unknown[]) => ({ revokedJtis: [] as string[] })),
  revokeSuperadminStanding: vi.fn(async (..._a: unknown[]) => undefined),
  invalidateSuperadminFlag: vi.fn(async (..._a: unknown[]) => undefined),
}));
vi.mock('../../infrastructure/cache/readThroughCache', async (orig) => ({
  ...(await orig<typeof import('../../infrastructure/cache/readThroughCache')>()),
  invalidateCached: (...a: unknown[]) => h.invalidateCached(...a),
}));
vi.mock('../../infrastructure/auth/keyResolutionCache', async (orig) => ({
  ...(await orig<typeof import('../../infrastructure/auth/keyResolutionCache')>()),
  invalidateJwtMembershipCache: (...a: unknown[]) => { h.order.push('membership'); return h.invalidateJwt(...a); },
}));
vi.mock('../../infrastructure/auth/superadminFlag', async (orig) => ({
  ...(await orig<typeof import('../../infrastructure/auth/superadminFlag')>()),
  revokeSuperadminStanding: (...a: unknown[]) => { h.order.push('superadmin'); return h.revokeSuperadminStanding(...a); },
  invalidateSuperadminFlag: (...a: unknown[]) => h.invalidateSuperadminFlag(...a),
}));
vi.mock('../auth/sessionRevocation', () => ({
  revokeSessionTokens: (...a: unknown[]) => { h.order.push('sessions'); return h.revokeSessionTokens(...a); },
  invalidateSessionVersion: vi.fn(async () => undefined),
}));
vi.mock('../../infrastructure/auth/usageLimitsExemptFlag', () => ({ invalidateUsageLimitsExemptFlag: vi.fn(async () => undefined) }));
vi.mock('../llm/tenantTokenAvailability', () => ({ tenantLimitsExemptMemberCacheKey: (id: number) => `tenant:limits-exempt-member:${id}` }));

import { setUserSuspended, setUserUsageLimitsExempt } from './adminUserManagement';
import { adminIssuerCacheKey } from '../../infrastructure/auth/superadminFlag';

const env = {} as Env;
const asDb = (d: unknown) => d as Db;

beforeEach(() => {
  h.order = [];
  for (const fn of [h.invalidateCached, h.invalidateJwt, h.revokeSessionTokens, h.revokeSuperadminStanding, h.invalidateSuperadminFlag]) fn.mockReset();
  h.revokeSessionTokens.mockResolvedValue({ revokedJtis: [] });
});

describe('setUserSuspended — cached standing', () => {
  it('regression: suspending revokes sessions FIRST, then strictly drops every membership entry and the superadmin standing', async () => {
    // update users → [], select tenant_members → two workspaces
    const db = fakeDb([[], [{ tenantId: 4 }, { tenantId: 5 }]]);
    await setUserSuspended(asDb(db), env, 'u1', true);

    expect(h.order[0]).toBe('sessions');
    expect(h.invalidateJwt).toHaveBeenCalledWith(env, 4, 'u1', 'revoke');
    expect(h.invalidateJwt).toHaveBeenCalledWith(env, 5, 'u1', 'revoke');
    expect(h.revokeSuperadminStanding).toHaveBeenCalledWith(env, 'u1');
    expect(h.revokeSessionTokens).toHaveBeenCalledTimes(1);
  });

  it('regression: suspending drops the cached choice of agent host in every workspace of the user', async () => {
    await setUserSuspended(asDb(fakeDb([[], [{ tenantId: 4 }, { tenantId: 5 }]])), env, 'u1', true);
    expect(h.invalidateCached).toHaveBeenCalledWith(env, 'llm:egress-hosts:4');
    expect(h.invalidateCached).toHaveBeenCalledWith(env, 'llm:egress-hosts:5');
  });

  it('regression: a failing cache drop still leaves sessions revoked and the other drops attempted, and the error surfaces', async () => {
    const boom = new Error('KV delete failed');
    h.invalidateJwt.mockImplementation(async (...a: unknown[]) => { if (a[1] === 4) throw boom; });
    const db = fakeDb([[], [{ tenantId: 4 }, { tenantId: 5 }]]);

    await expect(setUserSuspended(asDb(db), env, 'u1', true)).rejects.toBe(boom);

    expect(h.revokeSessionTokens).toHaveBeenCalledTimes(1);
    expect(h.invalidateJwt).toHaveBeenCalledWith(env, 5, 'u1', 'revoke');
    expect(h.revokeSuperadminStanding).toHaveBeenCalledWith(env, 'u1');
  });

  it('regression: re-activating drops the same entries as a grant, and revokes nothing', async () => {
    const db = fakeDb([[], [{ tenantId: 9 }]]);
    await setUserSuspended(asDb(db), env, 'u2', false);

    expect(h.invalidateJwt).toHaveBeenCalledWith(env, 9, 'u2', 'grant');
    expect(h.invalidateSuperadminFlag).toHaveBeenCalledWith(env, 'u2');
    expect(h.revokeSuperadminStanding).not.toHaveBeenCalled();
    expect(h.revokeSessionTokens).not.toHaveBeenCalled();
  });
});

describe('setUserUsageLimitsExempt — cached standing', () => {
  it('regression: drops the admin-issuer verdict, which carries the user\'s limitsExempt', async () => {
    const db = fakeDb([[{ isSuperadmin: true }], [{ tenantId: 4 }]]);
    await setUserUsageLimitsExempt(asDb(db), env, 'admin-1', false);
    expect(h.invalidateCached).toHaveBeenCalledWith(env, adminIssuerCacheKey('admin-1'));
  });
});
