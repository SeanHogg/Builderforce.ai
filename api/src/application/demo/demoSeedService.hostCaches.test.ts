/**
 * SEC-G022 follow-up: the demo reseed deletes visitor-made projects through `cascadeProjectDelete`,
 * handing it the Worker env, so the deleted sites' subdomain and custom-domain lookups and the
 * projects' "published" verdicts are dropped — a reseeded demo never keeps serving a deleted site.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeDb } from '../../../test/fakeDb';
import type { Db } from '../../infrastructure/database/connection';
import type { Env } from '../../env';

const h = vi.hoisted(() => ({
  invalidateCached: vi.fn(async (..._a: unknown[]) => undefined),
  invalidateCachedStrictInBackground: vi.fn((..._a: unknown[]) => undefined),
}));
vi.mock('../../infrastructure/cache/readThroughCache', async (orig) => ({
  ...(await orig<typeof import('../../infrastructure/cache/readThroughCache')>()),
  invalidateCached: (...a: unknown[]) => h.invalidateCached(...a),
  invalidateCachedStrictInBackground: (...a: unknown[]) => h.invalidateCachedStrictInBackground(...a),
}));
// The two transactional-endpoint wipes run on the same double.
vi.mock('../activity/activityLog', async (orig) => ({
  ...(await orig<typeof import('../activity/activityLog')>()),
  activityDatabase: (_env: unknown, db: unknown) => db,
}));
vi.mock('../llm/usageLedger', async (orig) => ({
  ...(await orig<typeof import('../llm/usageLedger')>()),
  resolveUsageDatabase: (_env: unknown, db: unknown) => db,
}));

import { wipeTenantContent } from './demoSeedService';
import { projectPublishedCacheKey } from '../ide/sitePublished';

const ENV = { marker: 'env' } as unknown as Env;

beforeEach(() => {
  h.invalidateCached.mockClear();
  h.invalidateCachedStrictInBackground.mockClear();
});

describe('demo reseed — wipeTenantContent', () => {
  it('regression: dropping a visitor-made project drops its site\'s host caches (read before the delete) and its published verdict', async () => {
    const db = fakeDb([
      // usage, activity, error events, error groups, key results, objective links, objectives,
      // initiatives, portfolios, knowledge documents
      [], [], [], [], [], [], [], [], [], [],
      // the tenant's site hosts, read BEFORE the project delete
      [{ subdomain: 'demo-shop', customDomain: 'demo.example.com' }],
      // the visitor-made projects deleted
      [{ id: 77 }],
      // the cascade: an unsplit database — the FK already took the site rows, so RETURNING is
      // empty — then the two telemetry detaches
      [], [], [],
      // the blueprint projects that remain
      [],
    ]);

    await wipeTenantContent(ENV, db as unknown as Db, 4, ['DEMO']);

    expect(h.invalidateCached).toHaveBeenCalledWith(ENV, 'site-lookup:demo-shop');
    expect(h.invalidateCached).toHaveBeenCalledWith(ENV, 'site-domain:demo.example.com');
    expect(h.invalidateCached).toHaveBeenCalledWith(ENV, projectPublishedCacheKey(77, 4));
    expect(h.invalidateCachedStrictInBackground).toHaveBeenCalledWith(ENV, 'site-lookup:demo-shop', expect.any(Number));
  });
});
