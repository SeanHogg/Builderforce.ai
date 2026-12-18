/**
 * `resolveAdminIssuer` — the LIVE read that decides whether a non-member key creator still
 * vouches for a key: only for a key minted from the admin console (`adminIssued`), and only while
 * the creator is an existing, unsuspended platform superadmin.
 */
import { describe, expect, it, vi } from 'vitest';
import { fakeDb } from '../../../test/fakeDb';

const cache = vi.hoisted(() => ({
  getOrSetCached: vi.fn(async (_env: unknown, _key: string, loader: () => Promise<unknown>) => loader()),
}));
vi.mock('../../infrastructure/cache/readThroughCache', () => ({
  getOrSetCached: cache.getOrSetCached,
  invalidateCached: vi.fn(async () => {}),
}));

import { adminIssuerCacheKey } from '../../infrastructure/auth/superadminFlag';
import { resolveAdminIssuer } from './gatewayActingWorkspace';

const ctxWith = (rows: unknown[]) => {
  const db = fakeDb([rows]);
  return { env: {}, get: () => db, set: () => undefined } as never;
};
const adminKey = (createdByUserId: string) => ({ createdByUserId, adminIssued: true });

describe('resolveAdminIssuer', () => {
  it('regression: a live, unsuspended superadmin vouches for their admin-console key, carrying only their usage-limit verdict', async () => {
    const standing = await resolveAdminIssuer(ctxWith([{ isSuperadmin: true, isSuspended: false, limitsExempt: true }]), adminKey('admin-1'));
    expect(standing).toEqual({ limitsExempt: true });
  });

  it('regression: a creator who is not a superadmin (demoted) does not vouch', async () => {
    expect(await resolveAdminIssuer(ctxWith([{ isSuperadmin: false, isSuspended: false, limitsExempt: false }]), adminKey('u1'))).toBeNull();
  });

  it('regression: a suspended superadmin does not vouch', async () => {
    expect(await resolveAdminIssuer(ctxWith([{ isSuperadmin: true, isSuspended: true, limitsExempt: true }]), adminKey('u2'))).toBeNull();
  });

  it('a creator with no users row does not vouch', async () => {
    expect(await resolveAdminIssuer(ctxWith([]), adminKey('u3'))).toBeNull();
  });

  it('regression: a key NOT minted from the admin console is never vouched for, even by a live superadmin, and nothing is read', async () => {
    cache.getOrSetCached.mockClear();
    const ctx = ctxWith([{ isSuperadmin: true, isSuspended: false, limitsExempt: true }]);
    expect(await resolveAdminIssuer(ctx, { createdByUserId: 'admin-removed', adminIssued: false })).toBeNull();
    expect(await resolveAdminIssuer(ctx, { createdByUserId: 'admin-removed' })).toBeNull();
    expect(cache.getOrSetCached).not.toHaveBeenCalled();
  });

  it('caches per user under the one spelled key', async () => {
    cache.getOrSetCached.mockClear();
    await resolveAdminIssuer(ctxWith([{ isSuperadmin: true, isSuspended: false, limitsExempt: false }]), adminKey('admin-1'));
    expect(cache.getOrSetCached.mock.calls[0]?.[1]).toBe(adminIssuerCacheKey('admin-1'));
    expect(adminIssuerCacheKey('admin-1')).toBe('gateway:admin-issuer:admin-1');
  });
});
