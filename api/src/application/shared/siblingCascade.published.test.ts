/**
 * Security review LOW-2 + LOW-3 and the SEC-G022 follow-up: the project-delete cascade is THE one
 * place a deleted project's caches are dropped — its "published" verdict (live preview) and its
 * site's subdomain and custom-domain lookups — for every caller (the project service, the demo
 * reseed, an import rollback), whether or not a storage purge was wired or planned. Each is dropped
 * twice: now, and again after the late-write window, so a read that loaded before the delete cannot
 * re-cache the old answer for the TTL. The drops run 25 at a time.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeDb } from '../../../test/fakeDb';
import type { Db } from '../../infrastructure/database/connection';
import type { CacheEnv } from '../../infrastructure/cache/readThroughCache';

const h = vi.hoisted(() => ({
  invalidateCached: vi.fn(async (..._a: unknown[]) => undefined),
  invalidateCachedStrictInBackground: vi.fn((..._a: unknown[]) => undefined),
}));
vi.mock('../../infrastructure/cache/readThroughCache', async (orig) => ({
  ...(await orig<typeof import('../../infrastructure/cache/readThroughCache')>()),
  invalidateCached: (...a: unknown[]) => h.invalidateCached(...a),
  invalidateCachedStrictInBackground: (...a: unknown[]) => h.invalidateCachedStrictInBackground(...a),
}));

import { cascadeProjectDelete } from './siblingCascade';
import { projectPublishedCacheKey } from '../ide/sitePublished';
import { LATE_WRITE_RECHECK_MS } from '../../infrastructure/cache/readThroughCache';

const ENV = { marker: 'env' } as unknown as CacheEnv;

beforeEach(() => {
  h.invalidateCached.mockReset();
  h.invalidateCached.mockImplementation(async () => undefined);
  h.invalidateCachedStrictInBackground.mockClear();
});

describe('cascadeProjectDelete — the published verdict', () => {
  it('regression: drops every deleted project\'s published verdict for its tenant, even when no site row is left to delete', async () => {
    // fakeDb answers every statement with no rows: the core FK already cascaded the sites.
    await cascadeProjectDelete(fakeDb() as unknown as Db, ENV, 3, [5, 6], []);
    expect(h.invalidateCached).toHaveBeenCalledWith(ENV, projectPublishedCacheKey(5, 3));
    expect(h.invalidateCached).toHaveBeenCalledWith(ENV, projectPublishedCacheKey(6, 3));
  });

  it('regression: drops it a second time after the late-write window (a racing read cannot re-cache "published")', async () => {
    await cascadeProjectDelete(fakeDb() as unknown as Db, ENV, 3, [7], []);
    expect(h.invalidateCachedStrictInBackground).toHaveBeenCalledWith(ENV, projectPublishedCacheKey(7, 3), LATE_WRITE_RECHECK_MS);
  });

  it('regression: drops through the env it is HANDED — no env is recovered from the database handle', async () => {
    await cascadeProjectDelete(fakeDb() as unknown as Db, ENV, 3, [8], []);
    for (const call of h.invalidateCached.mock.calls) expect(call[0]).toBe(ENV);
  });

  it('drops nothing for no projects', async () => {
    await cascadeProjectDelete(fakeDb() as unknown as Db, ENV, 3, [], [{ subdomain: 'kept', customDomain: null }]);
    expect(h.invalidateCached).not.toHaveBeenCalled();
    expect(h.invalidateCachedStrictInBackground).not.toHaveBeenCalled();
  });
});

describe('cascadeProjectDelete — the host caches', () => {
  it('regression: reads the hosts off the deleted site rows (RETURNING) and drops each subdomain and custom-domain lookup, now and later', async () => {
    const db = fakeDb([[{ subdomain: 'shop', customDomain: 'Shop.Example.com' }], [], []]);
    await cascadeProjectDelete(db as unknown as Db, ENV, 3, [9], []);

    expect(db.calls[0]).toMatchObject({ kind: 'delete', chain: ['where', 'returning'] });
    expect(h.invalidateCached).toHaveBeenCalledWith(ENV, 'site-lookup:shop');
    expect(h.invalidateCached).toHaveBeenCalledWith(ENV, 'site-domain:shop.example.com');
    expect(h.invalidateCachedStrictInBackground).toHaveBeenCalledWith(ENV, 'site-lookup:shop', LATE_WRITE_RECHECK_MS);
    expect(h.invalidateCachedStrictInBackground).toHaveBeenCalledWith(ENV, 'site-domain:shop.example.com', LATE_WRITE_RECHECK_MS);
  });

  it('regression: a site with no custom domain drops only its subdomain lookup', async () => {
    const db = fakeDb([[{ subdomain: 'plain', customDomain: null }], [], []]);
    await cascadeProjectDelete(db as unknown as Db, ENV, 3, [10], []);

    const keys = h.invalidateCached.mock.calls.map((c) => c[1]);
    expect(keys).toContain('site-lookup:plain');
    expect(keys.filter((k) => String(k).startsWith('site-domain:'))).toEqual([]);
  });

  it('regression: unsplit database — the FK already removed the site rows, RETURNING is empty, and the hosts read before the delete are still dropped', async () => {
    // Every statement answers no rows: on one database the core project delete cascaded the sites.
    const db = fakeDb();
    await cascadeProjectDelete(db as unknown as Db, ENV, 3, [11], [{ subdomain: 'early', customDomain: 'early.example.com' }]);

    expect(h.invalidateCached).toHaveBeenCalledWith(ENV, 'site-lookup:early');
    expect(h.invalidateCached).toHaveBeenCalledWith(ENV, 'site-domain:early.example.com');
    expect(h.invalidateCachedStrictInBackground).toHaveBeenCalledWith(ENV, 'site-lookup:early', LATE_WRITE_RECHECK_MS);
  });

  it('regression: the hosts read before the delete and the RETURNING rows are unioned, each host dropped once', async () => {
    const db = fakeDb([[{ subdomain: 'twice', customDomain: 'TWICE.example.com' }, { subdomain: 'late', customDomain: null }], [], []]);
    await cascadeProjectDelete(db as unknown as Db, ENV, 3, [12], [
      { subdomain: 'twice', customDomain: 'twice.example.com' },
      { subdomain: null, customDomain: null },
    ]);

    const keys = h.invalidateCached.mock.calls.map((c) => c[1]);
    expect(keys.filter((k) => k === 'site-lookup:twice')).toHaveLength(1);
    expect(keys.filter((k) => k === 'site-domain:twice.example.com')).toHaveLength(1);
    expect(keys).toContain('site-lookup:late');
    expect(keys).toHaveLength(4); // published verdict + three distinct hosts
  });

  it('regression: the drops run at most 25 at a time', async () => {
    const pending: Array<() => void> = [];
    h.invalidateCached.mockImplementation(() => new Promise<undefined>((resolve) => { pending.push(() => resolve(undefined)); }));
    const ids = Array.from({ length: 30 }, (_, i) => 100 + i);

    const done = cascadeProjectDelete(fakeDb() as unknown as Db, ENV, 3, ids, []);
    // Let the three statements settle and the first batch start.
    await vi.waitFor(() => expect(pending.length).toBe(25));
    expect(h.invalidateCached).toHaveBeenCalledTimes(25);

    pending.splice(0).forEach((release) => release());
    await vi.waitFor(() => expect(pending.length).toBe(5));
    pending.splice(0).forEach((release) => release());
    await done;
    expect(h.invalidateCached).toHaveBeenCalledTimes(30);
  });
});
