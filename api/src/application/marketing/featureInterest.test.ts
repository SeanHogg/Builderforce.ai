/**
 * HOST-G016 — "Use your own domain" is counted once per person, on the ONE waitlist primitive.
 *
 * The operator's number must be people, not clicks: a second ask writes nothing, audits nothing
 * and leaves the console cache alone. The demand read reports every platform feature, at zero
 * when nobody has asked, with distinct people and workspaces.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeDb } from '../../../test/fakeDb';

const h = vi.hoisted(() => ({
  recordActivity: vi.fn<typeof import('../activity/activityLog').recordActivity>(async () => undefined),
  invalidateCached: vi.fn(async () => undefined),
  getOrSetCached: vi.fn(async (_env: unknown, _key: string, loader: () => Promise<unknown>) => loader()),
}));

vi.mock('../activity/activityLog', () => ({ recordActivity: h.recordActivity }));
vi.mock('../../infrastructure/cache/readThroughCache', () => ({
  getOrSetCached: h.getOrSetCached,
  invalidateCached: h.invalidateCached,
}));

import type { Db } from '../../infrastructure/database/connection';
import type { Env } from '../../env';
import type { ActorIdentity } from '../activity/activityLog';
import {
  FEATURE_DEMAND_CACHE_KEY,
  featureDemand,
  getFeatureInterest,
  registerFeatureInterest,
} from './featureInterest';

const env = {} as Env;
const actor: ActorIdentity = { type: 'human', ref: 'user-1', name: 'Ada' };
const asked = new Date('2026-12-18T10:00:00.000Z');

const register = (db: ReturnType<typeof fakeDb>, email = 'Ada@Example.com') =>
  registerFeatureInterest(env, db as unknown as Db, {
    feature: 'platform:custom-domain', tenantId: 7, email, actor, source: 'project:42', projectId: 42,
  });

beforeEach(() => {
  h.recordActivity.mockClear();
  h.invalidateCached.mockClear();
  h.getOrSetCached.mockClear();
});

describe('registerFeatureInterest', () => {
  it('regression: a first ask joins the custom-domain list, audits it and drops the console cache', async () => {
    const db = fakeDb([[], [{ next: 1 }], [], [{ createdAt: asked }]]);
    const result = await register(db);

    expect(result).toEqual({ interested: true, registeredAt: asked.toISOString() });
    const insert = db.calls.find((call) => call.kind === 'insert');
    expect(insert?.payload).toMatchObject({ tenantId: 7, listKey: 'platform:custom-domain', email: 'ada@example.com', referrer: 'project:42' });
    expect(h.recordActivity).toHaveBeenCalledTimes(1);
    expect(h.recordActivity.mock.calls[0]![2]).toMatchObject({
      tenantId: 7, projectId: 42, verb: 'feature_interest.registered', targetType: 'platform_feature', targetId: 'platform:custom-domain',
    });
    expect(h.invalidateCached).toHaveBeenCalledWith(env, FEATURE_DEMAND_CACHE_KEY);
  });

  it('regression: a repeat ask is idempotent per person — no insert, no audit, no cache drop', async () => {
    const db = fakeDb([[{ createdAt: asked }]]);
    const result = await register(db);

    expect(result).toEqual({ interested: true, registeredAt: asked.toISOString() });
    expect(db.calls.map((call) => call.kind)).toEqual(['select']);
    expect(h.recordActivity).not.toHaveBeenCalled();
    expect(h.invalidateCached).not.toHaveBeenCalled();
  });

  it('regression: losing the unique-index race to the same person answers their registration instead of failing', async () => {
    // First read: not yet. joinPlatformList: tail, conflicting insert, its tenant-scoped re-read finds nothing
    // (the row is in another workspace) and throws; the person-scoped re-read finds it.
    const db = fakeDb([[], [{ next: 3 }], [], [], [{ createdAt: asked }]]);
    const result = await register(db);

    expect(result).toEqual({ interested: true, registeredAt: asked.toISOString() });
    expect(h.recordActivity).not.toHaveBeenCalled();
    expect(h.invalidateCached).not.toHaveBeenCalled();
  });
});

describe('getFeatureInterest', () => {
  it('reports a person who has not asked as not interested', async () => {
    await expect(getFeatureInterest(fakeDb([[]]) as unknown as Db, 'platform:custom-domain', 'a@b.co'))
      .resolves.toEqual({ interested: false, registeredAt: null });
  });
});

describe('featureDemand', () => {
  it('regression: counts distinct people and workspaces per feature, with each ask named by workspace', async () => {
    const db = fakeDb([
      [{ feature: 'platform:custom-domain', people: 2, workspaces: 1, firstAt: '2026-12-18T09:00:00.000Z', lastAt: asked }],
      [
        { id: 2, feature: 'platform:custom-domain', tenantId: 7, email: 'b@x.co', source: 'project:42', createdAt: asked },
        { id: 1, feature: 'platform:custom-domain', tenantId: 7, email: 'a@x.co', source: 'project:41', createdAt: '2026-12-18T09:00:00.000Z' },
      ],
      [{ id: 7, name: 'Acme' }],
    ]);
    const demand = await featureDemand(env, db as unknown as Db);

    expect(demand.features).toEqual([{
      feature: 'platform:custom-domain', people: 2, workspaces: 1,
      firstAt: '2026-12-18T09:00:00.000Z', lastAt: asked.toISOString(),
    }]);
    expect(demand.rows.map((row) => [row.email, row.tenantName, row.source])).toEqual([
      ['b@x.co', 'Acme', 'project:42'],
      ['a@x.co', 'Acme', 'project:41'],
    ]);
    expect(h.getOrSetCached.mock.calls[0]![1]).toBe(FEATURE_DEMAND_CACHE_KEY);
  });

  it('reports a feature nobody has asked for at zero rather than leaving it out', async () => {
    const db = fakeDb([[], []]);
    const demand = await featureDemand(env, db as unknown as Db);

    expect(demand.features).toEqual([{ feature: 'platform:custom-domain', people: 0, workspaces: 0, firstAt: null, lastAt: null }]);
    expect(demand.rows).toEqual([]);
    // No asks means no workspace-name lookup.
    expect(db.calls).toHaveLength(2);
  });
});
