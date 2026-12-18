/**
 * Security review LOW-1 + the SEC-G022 follow-up:
 *   - the admin-issuer verdict (`resolveAdminIssuer`) is read off the superadmin flag, so the flag's
 *     invalidation hook drops it too;
 *   - a SUSPENDED superadmin is not a superadmin;
 *   - a suspension drops the flag and the verdict strictly, with the late-write recheck.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({
  invalidateCached: vi.fn(async (..._a: unknown[]) => undefined),
  invalidateCachedStrict: vi.fn(async (..._a: unknown[]) => undefined),
  invalidateCachedStrictInBackground: vi.fn((..._a: unknown[]) => undefined),
  rows: [] as unknown[],
}));
vi.mock('../cache/readThroughCache', async (orig) => ({
  ...(await orig<typeof import('../cache/readThroughCache')>()),
  getOrSetCached: async (_env: unknown, _key: string, loader: () => Promise<unknown>) => loader(),
  invalidateCached: (...a: unknown[]) => h.invalidateCached(...a),
  invalidateCachedStrict: (...a: unknown[]) => h.invalidateCachedStrict(...a),
  invalidateCachedStrictInBackground: (...a: unknown[]) => h.invalidateCachedStrictInBackground(...a),
}));
vi.mock('../database/connection', () => ({
  buildDatabase: () => {
    const chain = { from: () => chain, where: () => chain, limit: async () => h.rows };
    return { select: () => chain };
  },
}));

import {
  adminIssuerCacheKey,
  invalidateSuperadminFlag,
  resolveAdminIssuerStanding,
  resolveIsSuperadmin,
  revokeSuperadminStanding,
  superadminFlagCacheKey,
} from './superadminFlag';
import { LATE_WRITE_RECHECK_MS } from '../cache/readThroughCache';

const env = {} as never;

beforeEach(() => {
  h.invalidateCached.mockClear();
  h.invalidateCachedStrict.mockClear();
  h.invalidateCachedStrictInBackground.mockClear();
});

describe('invalidateSuperadminFlag', () => {
  it('regression: drops the admin-issuer verdict along with the flag', async () => {
    await invalidateSuperadminFlag(env, 'admin-1');
    expect(h.invalidateCached).toHaveBeenCalledWith(env, superadminFlagCacheKey('admin-1'));
    expect(h.invalidateCached).toHaveBeenCalledWith(env, adminIssuerCacheKey('admin-1'));
  });

  it('spells the admin-issuer key once', () => {
    expect(adminIssuerCacheKey('admin-1')).toBe('gateway:admin-issuer:admin-1');
  });
});

describe('resolveIsSuperadmin', () => {
  it('regression: a suspended superadmin is not a superadmin', async () => {
    h.rows = [{ isSuperadmin: true, isSuspended: true }];
    expect(await resolveIsSuperadmin(env, 'sa-suspended')).toBe(false);
  });

  it('an unsuspended superadmin is', async () => {
    h.rows = [{ isSuperadmin: true, isSuspended: false }];
    expect(await resolveIsSuperadmin(env, 'sa-live')).toBe(true);
  });
});

describe('resolveAdminIssuerStanding', () => {
  const dbWith = (rows: unknown[]) => {
    const chain = { from: () => chain, where: () => chain, limit: async () => rows };
    return { select: () => chain } as never;
  };

  it('a live, unsuspended superadmin stands, carrying only their usage-limit verdict', async () => {
    expect(await resolveAdminIssuerStanding(env, dbWith([{ isSuperadmin: true, isSuspended: false, limitsExempt: true }]), 'a1'))
      .toEqual({ limitsExempt: true });
  });

  it('a demoted, suspended or missing user does not stand', async () => {
    expect(await resolveAdminIssuerStanding(env, dbWith([{ isSuperadmin: false, isSuspended: false, limitsExempt: true }]), 'a2')).toBeNull();
    expect(await resolveAdminIssuerStanding(env, dbWith([{ isSuperadmin: true, isSuspended: true, limitsExempt: true }]), 'a3')).toBeNull();
    expect(await resolveAdminIssuerStanding(env, dbWith([]), 'a4')).toBeNull();
  });
});

describe('revokeSuperadminStanding', () => {
  it('regression: strictly drops the flag and the admin-issuer verdict, each with the late-write recheck', async () => {
    await revokeSuperadminStanding(env, 'sa-1');
    for (const key of [superadminFlagCacheKey('sa-1'), adminIssuerCacheKey('sa-1')]) {
      expect(h.invalidateCachedStrict).toHaveBeenCalledWith(env, key);
      expect(h.invalidateCachedStrictInBackground).toHaveBeenCalledWith(env, key, LATE_WRITE_RECHECK_MS);
    }
  });
});
