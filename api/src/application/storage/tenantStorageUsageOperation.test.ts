import { beforeEach, describe, expect, it, vi } from 'vitest';

const m = vi.hoisted(() => ({
  measure: vi.fn(),
  latest: vi.fn(),
  record: vi.fn(),
  status: vi.fn(),
  notify: vi.fn(),
}));
vi.mock('./tenantStorageMeasure', () => ({ measureTenantStorage: m.measure }));
vi.mock('./tenantStorageUsageRepository', async () => {
  const actual = await vi.importActual<typeof import('./tenantStorageUsageRepository')>('./tenantStorageUsageRepository');
  return { ...actual, latestUsageForTenants: m.latest, recordTenantStorageMeasurements: m.record };
});
vi.mock('./tenantStorageCap', () => ({ tenantStorageStatus: m.status }));
vi.mock('./storageCapNotifier', async () => {
  const actual = await vi.importActual<typeof import('./storageCapNotifier')>('./storageCapNotifier');
  return { ...actual, notifyStorageThreshold: m.notify };
});
vi.mock('../observability/caughtErrorReporter', () => ({ reportCaughtError: vi.fn() }));

import { FRESH_MS, MAX_TENANTS_PER_RUN, NOTIFY_FLOOR_BYTES, PAGE, runTenantStorageUsage } from './tenantStorageUsageOperation';

const NOW = new Date('2026-12-15T12:00:00.000Z');

/** A drizzle stand-in for the keyset page read: pages of tenant ids, consumed in order. */
function tenantsDb(ids: number[]) {
  let cursor = 0;
  const limit = vi.fn(async () => {
    const page = ids.slice(cursor, cursor + PAGE).map((id) => ({ id }));
    cursor += PAGE;
    return page;
  });
  return { select: () => ({ from: () => ({ where: () => ({ orderBy: () => ({ limit }) }) }) }) } as never;
}

const measuredFor = (ids: number[], bytes: number) => new Map(ids.map((id) => [id, { bytes, byKey: {}, r2Bytes: 0 }]));

beforeEach(() => {
  Object.values(m).forEach((fn) => fn.mockReset());
  m.latest.mockResolvedValue(new Map());
  m.record.mockResolvedValue(undefined);
  m.notify.mockResolvedValue(1);
});

describe('runTenantStorageUsage', () => {
  it('measures every stale tenant in one batch per page and records the measurement', async () => {
    m.measure.mockImplementation(async (_env, _db, ids: number[]) => measuredFor(ids, 1_000));
    const result = await runTenantStorageUsage({ env: {} as never, db: tenantsDb([1, 2, 3]) }, NOW);
    expect(m.measure).toHaveBeenCalledTimes(1);
    expect(m.measure).toHaveBeenCalledWith(expect.anything(), expect.anything(), [1, 2, 3]);
    expect(m.record).toHaveBeenCalledWith(expect.anything(), expect.anything(), [
      { tenantId: 1, bytes: 1_000 }, { tenantId: 2, bytes: 1_000 }, { tenantId: 3, bytes: 1_000 },
    ], expect.any(Map), NOW);
    expect(result.counts).toMatchObject({ tenants: 3, measured: 3, skippedFresh: 0, pending: 0 });
    // Below the smallest possible 80% there is nothing to evaluate for a notice.
    expect(m.status).not.toHaveBeenCalled();
  });

  it('skips a tenant measured within the freshness window', async () => {
    m.latest.mockResolvedValue(new Map([[2, { tenantId: 2, bytes: 1, measuredAt: new Date(NOW.getTime() - FRESH_MS + 60_000).toISOString(), notified80At: null, notified100At: null }]]));
    m.measure.mockImplementation(async (_env, _db, ids: number[]) => measuredFor(ids, 1));
    const result = await runTenantStorageUsage({ env: {} as never, db: tenantsDb([1, 2, 3]) }, NOW);
    expect(m.measure).toHaveBeenCalledWith(expect.anything(), expect.anything(), [1, 3]);
    expect(result.counts).toMatchObject({ measured: 2, skippedFresh: 1 });
  });

  it('stops at the per-run budget and reports what is pending, so a rerun continues', async () => {
    const ids = Array.from({ length: MAX_TENANTS_PER_RUN + 50 }, (_, i) => i + 1);
    m.measure.mockImplementation(async (_env, _db, batch: number[]) => measuredFor(batch, 1));
    const result = await runTenantStorageUsage({ env: {} as never, db: tenantsDb(ids) }, NOW);
    expect(result.counts?.measured).toBe(MAX_TENANTS_PER_RUN);
    expect(result.counts?.pending).toBeGreaterThan(0);
  });

  it('mails owners only for tenants that are over 80% and owe a threshold, and counts it', async () => {
    m.measure.mockImplementation(async (_env, _db, ids: number[]) => measuredFor(ids, NOTIFY_FLOOR_BYTES));
    m.status.mockResolvedValue({ usedBytes: 45_000_000, capBytes: 50_000_000, plan: 'free', capped: false, ratio: 0.9 });
    const result = await runTenantStorageUsage({ env: {} as never, db: tenantsDb([7]) }, NOW);
    expect(m.notify).toHaveBeenCalledWith(expect.anything(), expect.anything(), { tenantId: 7, threshold: 80, usedBytes: 45_000_000, capBytes: 50_000_000 }, NOW);
    expect(result.counts).toMatchObject({ over80: 1, atCap: 0, mailed80: 1, mailed100: 0 });
  });

  it('regression: a threshold already mailed this month is not mailed again', async () => {
    m.latest.mockResolvedValue(new Map([[7, {
      tenantId: 7, bytes: 1, measuredAt: new Date(NOW.getTime() - 2 * FRESH_MS).toISOString(),
      notified80At: '2026-12-01T00:00:00.000Z', notified100At: null,
    }]]));
    m.measure.mockImplementation(async (_env, _db, ids: number[]) => measuredFor(ids, NOTIFY_FLOOR_BYTES));
    m.status.mockResolvedValue({ usedBytes: 45_000_000, capBytes: 50_000_000, plan: 'free', capped: false, ratio: 0.9 });
    const result = await runTenantStorageUsage({ env: {} as never, db: tenantsDb([7]) }, NOW);
    expect(m.notify).not.toHaveBeenCalled();
    expect(result.counts).toMatchObject({ over80: 1, mailed80: 0 });
  });

  it('mails the 100% notice at the cap', async () => {
    m.measure.mockImplementation(async (_env, _db, ids: number[]) => measuredFor(ids, 60_000_000));
    m.status.mockResolvedValue({ usedBytes: 60_000_000, capBytes: 50_000_000, plan: 'free', capped: true, ratio: 1.2 });
    const result = await runTenantStorageUsage({ env: {} as never, db: tenantsDb([7]) }, NOW);
    expect(m.notify).toHaveBeenCalledWith(expect.anything(), expect.anything(), expect.objectContaining({ threshold: 100 }), NOW);
    expect(result.counts).toMatchObject({ atCap: 1, mailed100: 1 });
  });

  it('an unlimited tenant is never mailed', async () => {
    m.measure.mockImplementation(async (_env, _db, ids: number[]) => measuredFor(ids, 900_000_000));
    m.status.mockResolvedValue({ usedBytes: 900_000_000, capBytes: -1, plan: 'teams', capped: false, ratio: 0 });
    await runTenantStorageUsage({ env: {} as never, db: tenantsDb([7]) }, NOW);
    expect(m.notify).not.toHaveBeenCalled();
  });
});
