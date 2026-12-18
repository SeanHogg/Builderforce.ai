/**
 * SEC-G022 follow-up: rolling back an import deletes its projects, then runs `cascadeProjectDelete`
 * with the store's env, so the deleted sites' subdomain and custom-domain lookups and the projects'
 * "published" verdicts are dropped — a rolled-back import never keeps serving a deleted site.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeDb } from '../../../test/fakeDb';
import type { Db } from '../../infrastructure/database/connection';
import type { Env } from '../../env';

const h = vi.hoisted(() => ({
  invalidateCached: vi.fn(async (..._a: unknown[]) => undefined),
  invalidateCachedStrictInBackground: vi.fn((..._a: unknown[]) => undefined),
  bumpTenantProjectCount: vi.fn(async (..._a: unknown[]) => undefined),
}));
vi.mock('../../infrastructure/cache/readThroughCache', async (orig) => ({
  ...(await orig<typeof import('../../infrastructure/cache/readThroughCache')>()),
  invalidateCached: (...a: unknown[]) => h.invalidateCached(...a),
  invalidateCachedStrictInBackground: (...a: unknown[]) => h.invalidateCachedStrictInBackground(...a),
}));
vi.mock('../tenant/tenantResourceCounts', async (orig) => ({
  ...(await orig<typeof import('../tenant/tenantResourceCounts')>()),
  bumpTenantProjectCount: (...a: unknown[]) => h.bumpTenantProjectCount(...a),
}));

import { createMigrationStore } from './migrationStore';
import { projectPublishedCacheKey } from '../ide/sitePublished';

const ENV = { marker: 'env' } as unknown as Env;

beforeEach(() => {
  h.invalidateCached.mockClear();
  h.invalidateCachedStrictInBackground.mockClear();
  h.bumpTenantProjectCount.mockClear();
});

describe('import rollback — rollbackImport', () => {
  it('regression: the rolled-back projects\' site host caches and published verdicts are dropped', async () => {
    const db = fakeDb([
      // the tenant's site hosts, read BEFORE the transaction deletes the projects
      [{ subdomain: 'imported', customDomain: 'imported.example.com' }],
      // in the transaction: tasks, board connections and projects removed, the run read, the run marked
      [], [], [{ id: 88 }], [], [],
      // after the commit, the cascade: an unsplit database — the FK already took the site rows, so
      // RETURNING is empty — then the two detaches
      [], [], [],
    ]);

    const removed = await createMigrationStore(db as unknown as Db, ENV).rollbackImport('run-1', 6);

    expect(removed).toMatchObject({ projectsRemoved: 1 });
    expect(h.invalidateCached).toHaveBeenCalledWith(ENV, 'site-lookup:imported');
    expect(h.invalidateCached).toHaveBeenCalledWith(ENV, 'site-domain:imported.example.com');
    expect(h.invalidateCached).toHaveBeenCalledWith(ENV, projectPublishedCacheKey(88, 6));
    expect(h.invalidateCachedStrictInBackground).toHaveBeenCalledWith(ENV, 'site-domain:imported.example.com', expect.any(Number));
  });
});
