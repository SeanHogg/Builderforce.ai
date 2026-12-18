/**
 * Security review MED-2: a suspended user has NO membership. The gateway (a `bfk_*` key's creator,
 * a JWT caller) and `authMiddleware` both ask `resolveTenantMembership`, so a suspension stops every
 * key the user minted instead of leaving them running under the member path.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { resolveTenantMembership } from './tenantMembership';
import { __clearL1CacheForTests } from '../../infrastructure/cache/readThroughCache';
import type { Db } from '../../infrastructure/database/connection';
import type { Env } from '../../env';

function fakeDb(rows: () => unknown[]) {
  const chain = {
    from: () => chain, innerJoin: () => chain, where: () => chain,
    limit: async () => rows(),
  };
  const select = vi.fn((_columns?: Record<string, unknown>) => chain);
  return { db: { select } as unknown as Db, select };
}

const env = {} as Env;

beforeEach(() => __clearL1CacheForTests());

describe('resolveTenantMembership — suspension', () => {
  it('regression: an active member who is suspended has no membership', async () => {
    const { db } = fakeDb(() => [{ userId: 'u', role: 'owner', isSuperadmin: false, isSuspended: true, limitsExempt: false }]);
    expect(await resolveTenantMembership(env, () => db, 31, 'u')).toBeNull();
  });

  it('regression: a suspended superadmin member has no membership either', async () => {
    const { db } = fakeDb(() => [{ userId: 'sa', role: 'owner', isSuperadmin: true, isSuspended: true, limitsExempt: true }]);
    expect(await resolveTenantMembership(env, () => db, 32, 'sa')).toBeNull();
  });

  it('an unsuspended member keeps their membership', async () => {
    const { db } = fakeDb(() => [{ userId: 'u', role: 'developer', isSuperadmin: false, isSuspended: false, limitsExempt: false }]);
    expect(await resolveTenantMembership(env, () => db, 33, 'u')).toEqual({ isSuperadmin: false, limitsExempt: false, role: 'developer' });
  });

  it('reads the suspension flag in the same membership query', async () => {
    const { db, select } = fakeDb(() => []);
    await resolveTenantMembership(env, () => db, 34, 'u');
    expect(Object.keys(select.mock.calls[0]?.[0] ?? {})).toContain('isSuspended');
  });
});
