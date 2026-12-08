import { describe, expect, it, vi } from 'vitest';
import { fakeDb } from '../../../test/fakeDb';
import type { Db } from '../../infrastructure/database/connection';

const keys: string[] = [];
vi.mock('../../infrastructure/cache/readThroughCache', () => ({
  getOrSetCached: async (_e: unknown, key: string, load: () => Promise<unknown>) => { keys.push(key); return load(); },
}));
const txDb = { tx: true };
vi.mock('../../infrastructure/database/connection', () => ({
  buildTransactionalDatabase: () => txDb,
  databaseForConnection: (_e: unknown, target: string, core: unknown) => ({ target, core }),
}));
const vacuumRelation = vi.fn(async (..._a: unknown[]) => undefined);
vi.mock('../maintenance/tableMaintenance', () => ({ vacuumRelation: (...a: unknown[]) => vacuumRelation(...a) }));
vi.mock('../observability/errorLogQuery', () => ({
  queryErrorLog: async () => ({ rows: [1] }),
  summarizeErrorLog: async () => ({ groups: [] }),
  listErrorLogSources: async () => ['s'],
  getErrorLogEntry: async (db: unknown, id: number) => ({ db, id }),
}));
vi.mock('./platformRollup', () => ({ computePlatformRollup: async (_d: unknown, days: number) => ({ days }) }));

const { cachedPlatformRollup, adminErrorLogPage, adminErrorLogEntry, vacuumAdminTarget, listEmailDeliveryFailures } =
  await import('./adminErrorsAndEmailFailures');
const env = {} as never;

describe('admin platform-health reads', () => {
  it('caches the rollup per window', async () => {
    expect(await cachedPlatformRollup(env, fakeDb() as unknown as Db, 7)).toEqual({ days: 7 });
    expect(keys).toContain('admin:platform-rollup:d:7');
  });
  it('error log page merges rows, summary and sources from the operational db', async () => {
    const page = await adminErrorLogPage(env, { limit: 50, offset: 0 } as never);
    expect(page).toEqual({ rows: [1], summary: { groups: [] }, sources: ['s'] });
    expect(keys.some((k) => k.startsWith('admin:errors:'))).toBe(true);
  });
  it('error log entry reads the operational db', async () => {
    expect(await adminErrorLogEntry(env, 4)).toEqual({ db: txDb, id: 4 });
  });
  it('vacuum targets the chosen connection', async () => {
    const core = fakeDb() as unknown as Db;
    await vacuumAdminTarget(env, core, 'transactional', 'tbl');
    expect(vacuumRelation).toHaveBeenCalledWith({ target: 'transactional', core }, 'tbl');
  });
});

describe('listEmailDeliveryFailures', () => {
  it('pages and flags hasMore from the filtered count', async () => {
    const db = fakeDb([[{ id: 1, deliveryType: 'otp' }], [{ count: 5 }], [{ total: 5 }], [{ deliveryType: 'otp' }]]);
    const res = await listEmailDeliveryFailures(db as unknown as Db, { q: 'x', deliveryType: 'otp', limit: 1, offset: 0 });
    expect(res).toMatchObject({ total: 5, returned: 1, hasMore: true, deliveryTypes: ['otp'], summary: { total: 5 } });
    expect(db.calls).toHaveLength(4);
  });
  it('falls back to an empty summary when the ledger is empty', async () => {
    const db = fakeDb([[], [], [], []]);
    const res = await listEmailDeliveryFailures(db as unknown as Db, { limit: 50, offset: 0 });
    expect(res).toMatchObject({ total: 0, hasMore: false, summary: { total: 0, latestAt: null } });
  });
});
