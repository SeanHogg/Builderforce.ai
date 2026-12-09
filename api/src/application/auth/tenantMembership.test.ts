import { beforeEach, describe, expect, it, vi } from 'vitest';
import { resolveTenantMembership } from './tenantMembership';
import { membershipChanged } from '../tenant/membershipChanged';
import { __clearL1CacheForTests, setCached } from '../../infrastructure/cache/readThroughCache';
import { jwtMembershipHash, keyCacheKey } from '../../infrastructure/auth/keyResolutionCache';
import type { Db } from '../../infrastructure/database/connection';
import type { Env } from '../../env';

vi.mock('../kernel/TeamRoster', () => ({ invalidateTeamCaches: vi.fn(async () => undefined) }));

function fakeDb(rows: () => unknown[]) {
  const chain = {
    from: () => chain, innerJoin: () => chain, where: () => chain,
    limit: async () => rows(),
  };
  const select = vi.fn(() => chain);
  return { db: { select } as unknown as Db, select };
}

const env = {} as Env;

beforeEach(() => __clearL1CacheForTests());

describe('resolveTenantMembership', () => {
  it('returns the current role, superadmin flag and usage-limit exemption of an active member', async () => {
    const { db } = fakeDb(() => [{ userId: 'u', role: 'manager', isSuperadmin: false, limitsExempt: false }]);
    expect(await resolveTenantMembership(env, () => db, 1, 'u')).toEqual({ isSuperadmin: false, limitsExempt: false, role: 'manager' });
  });

  it('keeps authority and exemption apart: an ENFORCED superadmin is not limits-exempt', async () => {
    const { db } = fakeDb(() => [{ userId: 'u', role: 'owner', isSuperadmin: true, limitsExempt: false }]);
    expect(await resolveTenantMembership(env, () => db, 11, 'u')).toEqual({ isSuperadmin: true, limitsExempt: false, role: 'owner' });
  });

  it('an entry cached before `limitsExempt` existed reads as the default rule (exempt iff superadmin)', async () => {
    await setCached(env, keyCacheKey('jwt', jwtMembershipHash(12, 'u')), { ok: true, payload: { isSuperadmin: true, role: 'owner' } }, { kvTtlSeconds: 60 });
    const { db, select } = fakeDb(() => []);
    const legacy = await resolveTenantMembership(env, () => db, 12, 'u');
    expect(select).not.toHaveBeenCalled();
    expect(legacy).toEqual({ isSuperadmin: true, limitsExempt: true, role: 'owner' });
  });

  it('returns null for a non-member', async () => {
    const { db } = fakeDb(() => []);
    expect(await resolveTenantMembership(env, () => db, 1, 'gone')).toBeNull();
  });

  it('serves a warm hit without opening the database', async () => {
    const { db, select } = fakeDb(() => [{ userId: 'u', role: 'developer', isSuperadmin: false }]);
    const loadDb = vi.fn(() => db);
    await resolveTenantMembership(env, loadDb, 2, 'u');
    await resolveTenantMembership(env, loadDb, 2, 'u');
    expect(select).toHaveBeenCalledTimes(1);
    expect(loadDb).toHaveBeenCalledTimes(1);
  });

  it('a membership write (membershipChanged) makes a removal bite on the next read', async () => {
    let rows: unknown[] = [{ userId: 'u', role: 'owner', isSuperadmin: false }];
    const { db } = fakeDb(() => rows);
    expect(await resolveTenantMembership(env, () => db, 3, 'u')).not.toBeNull();

    rows = [];
    await membershipChanged(env, 3, ['u'], 'revoke');
    expect(await resolveTenantMembership(env, () => db, 3, 'u')).toBeNull();
  });
});

describe('regression: the service seat is carried on the membership (AUTH-G025)', () => {
  it('flags a `service` membership so person-only gates (terms) can exempt it, and only that one', async () => {
    const { db } = fakeDb(() => [{ userId: 'qa', role: 'viewer', isSuperadmin: false, limitsExempt: false, seatKind: 'service' }]);
    expect(await resolveTenantMembership(env, () => db, 21, 'qa')).toMatchObject({ role: 'viewer', isService: true });
    const person = fakeDb(() => [{ userId: 'p', role: 'viewer', isSuperadmin: false, limitsExempt: false, seatKind: 'seat' }]);
    expect((await resolveTenantMembership(env, () => person.db, 22, 'p'))?.isService).toBeUndefined();
  });
});
