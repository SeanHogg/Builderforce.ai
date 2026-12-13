import { beforeEach, describe, expect, it, vi } from 'vitest';

const { invalidate } = vi.hoisted(() => ({ invalidate: vi.fn(async (_env: unknown, _key: string) => undefined) }));
vi.mock('../../infrastructure/cache/readThroughCache', () => ({
  // No KV in a unit test: the loader runs every time, which is the behaviour under test here.
  getOrSetCached: async (_env: unknown, _key: string, loader: () => Promise<unknown>) => loader(),
  invalidateCached: invalidate,
  invalidateCachedAll: async (env: unknown, keys: readonly string[]) => { await Promise.all(keys.map((key) => invalidate(env, key))); },
}));

import {
  getTenantStorageUsage,
  latestUsageForTenants,
  recordTenantStorageMeasurements,
  sameUtcMonth,
  tenantStorageUsageCacheKey,
} from './tenantStorageUsageRepository';

const NOW = new Date('2026-12-15T12:00:00.000Z');

function insertDb() {
  const values = vi.fn(async () => undefined);
  return { db: { insert: () => ({ values }) } as never, values };
}

describe('recordTenantStorageMeasurements', () => {
  beforeEach(() => invalidate.mockClear());

  it('appends ONE row per tenant in a single insert and invalidates each tenant\'s cached usage', async () => {
    const { db, values } = insertDb();
    await recordTenantStorageMeasurements(undefined, db, [{ tenantId: 1, bytes: 10.4 }, { tenantId: 2, bytes: 20 }], new Map(), NOW);
    expect(values).toHaveBeenCalledTimes(1);
    const rows = (values.mock.calls[0] as unknown as [Array<{ tenantId: number; bytes: number }>])[0];
    expect(rows.map((row) => [row.tenantId, row.bytes])).toEqual([[1, 10], [2, 20]]);
    expect(invalidate.mock.calls.map((call) => (call as unknown as [unknown, string])[1])).toEqual([tenantStorageUsageCacheKey(1), tenantStorageUsageCacheKey(2)]);
  });

  it('carries the notify stamps forward inside the same UTC month, and drops last month\'s', async () => {
    const { db, values } = insertDb();
    const previous = new Map([
      [1, { tenantId: 1, bytes: 1, measuredAt: '2026-12-01T00:00:00.000Z', notified80At: '2026-12-01T00:00:00.000Z', notified100At: null }],
      [2, { tenantId: 2, bytes: 1, measuredAt: '2026-11-20T00:00:00.000Z', notified80At: '2026-11-20T00:00:00.000Z', notified100At: '2026-11-21T00:00:00.000Z' }],
    ]);
    await recordTenantStorageMeasurements(undefined, db, [{ tenantId: 1, bytes: 5 }, { tenantId: 2, bytes: 5 }], previous, NOW);
    const rows = (values.mock.calls[0] as unknown as [Array<{ notified80At: Date | null; notified100At: Date | null }>])[0];
    expect(rows[0]?.notified80At?.toISOString()).toBe('2026-12-01T00:00:00.000Z');
    expect(rows[0]?.notified100At).toBeNull();
    expect(rows[1]?.notified80At).toBeNull();
    expect(rows[1]?.notified100At).toBeNull();
  });

  it('writes nothing for an empty page', async () => {
    const { db, values } = insertDb();
    await recordTenantStorageMeasurements(undefined, db, [], new Map(), NOW);
    expect(values).not.toHaveBeenCalled();
  });
});

describe('reads', () => {
  const row = (tenantId: number, bytes: number, measuredAt: string) => ({ id: `r${tenantId}${bytes}`, tenantId, bytes, measuredAt: new Date(measuredAt), notified80At: null, notified100At: null });

  it('getTenantStorageUsage answers the newest row, or null when never measured', async () => {
    const dbWith = (rows: unknown[]) => ({ select: () => ({ from: () => ({ where: () => ({ orderBy: () => ({ limit: async () => rows }) }) }) }) }) as never;
    await expect(getTenantStorageUsage(undefined, dbWith([row(1, 99, '2026-12-01T00:00:00Z')]), 1)).resolves.toMatchObject({ tenantId: 1, bytes: 99 });
    await expect(getTenantStorageUsage(undefined, dbWith([]), 1)).resolves.toBeNull();
  });

  it('latestUsageForTenants reads every tenant in ONE query and keeps each tenant\'s newest row', async () => {
    const select = vi.fn(() => ({ from: () => ({ where: () => ({ orderBy: async () => [
      row(1, 30, '2026-12-10T00:00:00Z'), row(1, 10, '2026-12-01T00:00:00Z'), row(2, 5, '2026-12-02T00:00:00Z'),
    ] }) }) }));
    const latest = await latestUsageForTenants(undefined, { select } as never, [1, 2]);
    expect(select).toHaveBeenCalledTimes(1);
    expect(latest.get(1)?.bytes).toBe(30);
    expect(latest.get(2)?.bytes).toBe(5);
  });
});

describe('sameUtcMonth', () => {
  it('is true only for a stamp in the current UTC calendar month', () => {
    expect(sameUtcMonth('2026-12-01T00:00:00.000Z', NOW)).toBe(true);
    expect(sameUtcMonth('2026-11-30T23:59:59.000Z', NOW)).toBe(false);
    expect(sameUtcMonth(null, NOW)).toBe(false);
  });
});
