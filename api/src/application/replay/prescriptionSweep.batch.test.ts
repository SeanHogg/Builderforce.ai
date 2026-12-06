import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Env } from '../../env';
import type { Db } from '../../infrastructure/database/connection';

const { reportCaughtError, getSite, limits, activeRows } = vi.hoisted(() => ({
  reportCaughtError: vi.fn(),
  getSite: vi.fn(),
  limits: [] as number[],
  activeRows: { current: [] as Array<{ siteId: string; tenantId: number }> },
}));

vi.mock('../observability/caughtErrorReporter', () => ({ reportCaughtError }));
vi.mock('./replaySites', () => ({ getSite, getSiteForTenant: vi.fn() }));
vi.mock('./prescriptionVerify', () => ({ verifySite: vi.fn(async () => 0) }));
vi.mock('./prescriptionDraft', () => ({ draftPrescriptions: vi.fn(async () => 0) }));
vi.mock('./prescriptionAggregates', () => ({ buildSiteAggregates: vi.fn(), PRESCRIPTION_WINDOW_DAYS: 14 }));
vi.mock('../../infrastructure/cache/readThroughCache', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  peekCached: vi.fn(async () => false),
  setCached: vi.fn(async () => undefined),
}));
vi.mock('./replayDatabase', () => {
  const chain: Record<string, unknown> = {};
  for (const m of ['select', 'from', 'where', 'groupBy', 'orderBy']) chain[m] = () => chain;
  chain.limit = async (n: number) => { limits.push(n); return activeRows.current.slice(0, n); };
  return { replayTelemetryDb: () => chain };
});

import { MAX_ACTIVE_SITES_PER_RUN, runPrescriptionSweep } from './prescriptionSweep';

const sites = (n: number) => Array.from({ length: n }, (_, i) => ({ siteId: `s${i}`, tenantId: 1 }));

beforeEach(() => {
  vi.clearAllMocks();
  limits.length = 0;
  getSite.mockResolvedValue(null);
});

describe('runPrescriptionSweep batching', () => {
  it('regression: runPrescriptionSweep isolates a throwing site and reports it, the rest are visited', async () => {
    activeRows.current = sites(3);
    getSite.mockRejectedValueOnce(new Error('site read failed'));
    const result = await runPrescriptionSweep({} as Env, {} as Db);
    expect(getSite).toHaveBeenCalledTimes(3);
    expect(reportCaughtError).toHaveBeenCalledTimes(1);
    expect(reportCaughtError.mock.calls[0]![1]).toMatchObject({ operation: 'runPrescriptionSweep', context: { details: { siteId: 's0' } } });
    expect(result.notReached).toBe(0);
  });

  it('regression: runPrescriptionSweep bounds its site read and reports the sites it did not reach', async () => {
    activeRows.current = sites(MAX_ACTIVE_SITES_PER_RUN + 5);
    const result = await runPrescriptionSweep({} as Env, {} as Db);
    expect(limits).toEqual([MAX_ACTIVE_SITES_PER_RUN + 1]);
    expect(getSite).toHaveBeenCalledTimes(MAX_ACTIVE_SITES_PER_RUN);
    expect(result.notReached).toBe(1);
  });
});
