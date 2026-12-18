/**
 * HOST-G016 — the `platform:` list namespace.
 *
 * Platform feature demand (`featureInterest.ts`, e.g. `platform:custom-domain`)
 * rides `waitlist_entries`, the same table tenants keep their own product
 * waitlists in. The namespace is what keeps the two apart: a tenant can neither
 * write a platform row (it would inflate the operator's demand count) nor read,
 * invite or close one.
 */
import { describe, expect, it, vi } from 'vitest';
import { PgDialect } from 'drizzle-orm/pg-core';
import type { SQL } from 'drizzle-orm';
import { fakeDb } from '../../../test/fakeDb';
import type { Db } from '../../infrastructure/database/connection';
import type { Env } from '../../env';
import type { ActorIdentity } from '../activity/activityLog';

vi.mock('../activity/activityLog', () => ({ recordActivity: vi.fn(async () => undefined) }));

const {
  joinList, joinPlatformList, isPlatformListKey, inviteFromList, markOutcome, listEntries, waitlistOverview, conversionFunnel,
  WaitlistError, PLATFORM_LIST_PREFIX,
} = await import('./waitlist');

const asDb = (db: ReturnType<typeof fakeDb>) => db as unknown as Db;
const env = {} as Env;
const actor = { userId: 'u1' } as unknown as ActorIdentity;

/** Renders the WHERE of the n-th recorded statement. */
const whereOf = (db: ReturnType<typeof fakeDb>, index = 0) => {
  const where = db.calls[index]?.where;
  expect(where, `statement ${index} has a WHERE`).toBeDefined();
  return new PgDialect().sqlToQuery(where as SQL);
};

const excludesPlatformLists = (query: { sql: string; params: unknown[] }) => {
  expect(query.sql.toLowerCase()).toContain('not like');
  expect(query.params).toContain(`${PLATFORM_LIST_PREFIX}%`);
};

describe('regression: the platform: waitlist namespace (HOST-G016)', () => {
  it('recognises platform keys regardless of case or padding', () => {
    expect(isPlatformListKey('platform:custom-domain')).toBe(true);
    expect(isPlatformListKey('  Platform:Custom-Domain ')).toBe(true);
    expect(isPlatformListKey('beta')).toBe(false);
    expect(isPlatformListKey('my-platform:list')).toBe(false);
  });

  it('regression: a tenant cannot join a platform list, and nothing is queried', async () => {
    const db = fakeDb();
    await expect(joinList(asDb(db), 7, { listKey: 'platform:custom-domain', email: 'a@b.co' }))
      .rejects.toBeInstanceOf(WaitlistError);
    await expect(joinList(asDb(db), 7, { listKey: ' PLATFORM:custom-domain', email: 'a@b.co' }))
      .rejects.toBeInstanceOf(WaitlistError);
    expect(db.calls).toHaveLength(0);
  });

  it('a tenant list still joins through joinList', async () => {
    const row = { id: 1, listKey: 'beta', email: 'a@b.co', position: 1 };
    const db = fakeDb([[{ next: 1 }], [], [row]]);
    await expect(joinList(asDb(db), 7, { listKey: 'beta', email: 'a@b.co' })).resolves.toEqual(row);
  });

  it('regression: joinPlatformList refuses a key outside the platform namespace', async () => {
    const db = fakeDb();
    await expect(joinPlatformList(asDb(db), 7, { listKey: 'beta', email: 'a@b.co' }))
      .rejects.toBeInstanceOf(WaitlistError);
    expect(db.calls).toHaveLength(0);
  });

  it('joinPlatformList writes a platform row with the tenant it was asked from', async () => {
    const row = { id: 3, listKey: 'platform:custom-domain', email: 'a@b.co', tenantId: 7 };
    const db = fakeDb([[{ next: 1 }], [], [row]]);
    await expect(joinPlatformList(asDb(db), 7, { listKey: 'platform:custom-domain', email: 'A@B.co' })).resolves.toEqual(row);
    expect(db.calls[1]?.payload).toMatchObject({ tenantId: 7, listKey: 'platform:custom-domain', email: 'a@b.co' });
  });

  it('regression: the tenant overview never counts platform lists', async () => {
    const db = fakeDb([[], []]);
    await waitlistOverview(asDb(db), 7);
    excludesPlatformLists(whereOf(db, 0));
  });

  it('regression: listing a list never returns platform rows', async () => {
    const db = fakeDb([[]]);
    await listEntries(asDb(db), 7, 'platform:custom-domain');
    excludesPlatformLists(whereOf(db, 0));
  });

  it('regression: inviting from a list never touches platform rows', async () => {
    const db = fakeDb([[]]);
    await inviteFromList(asDb(db), env, 7, actor, 'platform:custom-domain', ['a@b.co']);
    excludesPlatformLists(whereOf(db, 0));
  });

  it('regression: the conversion funnel never counts platform rows, for one list or all', async () => {
    const all = fakeDb([[]]);
    await conversionFunnel(asDb(all), 7);
    excludesPlatformLists(whereOf(all, 0));

    const one = fakeDb([[]]);
    await conversionFunnel(asDb(one), 7, 'platform:custom-domain');
    excludesPlatformLists(whereOf(one, 0));
  });

  it('regression: marking an outcome never closes a platform row', async () => {
    const db = fakeDb([[], []]);
    await markOutcome(asDb(db), 7, 'a@b.co', 'joined');
    excludesPlatformLists(whereOf(db, 0));
  });
});
