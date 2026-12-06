import { beforeEach, describe, expect, it, vi } from 'vitest';
import { buildDatabase, type Db } from '../../infrastructure/database/connection';
import { computeEngineeringInsights } from '../insights/engineeringInsights';
import { dueSnapshots, owingTenantsQuery, rollingPeriods, SNAPSHOTABLE_LENSES } from './lensSnapshots';
import { reportCaughtError } from '../observability/caughtErrorReporter';
import { BATCH_SIZES } from '../operations/batchSizes';
import type { Env } from '../../env';

vi.mock('../insights/engineeringInsights', () => ({ computeEngineeringInsights: vi.fn() }));
vi.mock('../metrics/workforceMetrics', () => ({ computeDora: vi.fn().mockResolvedValue({}) }));
vi.mock('../insights/complianceInsights', () => ({ computeComplianceSummary: vi.fn().mockResolvedValue({}) }));
vi.mock('../insights/financeInsights', () => ({ computeFinanceInsights: vi.fn().mockResolvedValue({}) }));
vi.mock('../insights/allocationInsights', () => ({ computeAllocationInsights: vi.fn().mockResolvedValue({}) }));
vi.mock('../observability/caughtErrorReporter', () => ({ reportCaughtError: vi.fn() }));

const sqlDb = buildDatabase({ NEON_DATABASE_URL: 'postgresql://user:pw@localhost/db' } as Parameters<typeof buildDatabase>[0]);
const now = new Date('2026-10-17T12:00:00Z');
const periods = rollingPeriods(now).map((p) => p.period);

/** The same drizzle-shaped fake `lensSnapshots.test.ts` uses; `limits` records each `.limit(n)`. */
function fakeDb(selectResults: unknown[][]) {
  const queue = [...selectResults];
  const limits: number[] = [];
  const chain = (result: unknown[]) => {
    const self: Record<string, unknown> = {};
    for (const m of ['from', 'where', 'orderBy']) self[m] = () => self;
    self.limit = (n: number) => { limits.push(n); return self; };
    self.then = (resolve: (v: unknown) => unknown, reject?: (e: unknown) => unknown) => Promise.resolve(result).then(resolve, reject);
    return self;
  };
  const db = {
    select: () => chain(queue.shift() ?? []),
    insert: () => ({ values: () => ({ onConflictDoUpdate: async () => undefined }) }),
  } as unknown as Db;
  return { db, limits };
}

beforeEach(() => vi.clearAllMocks());

describe('dueSnapshots batch size', () => {
  it('regression: the owing-tenant window defaults to BATCH_SIZES and honours an explicit batchSize', async () => {
    const dflt = fakeDb([[]]);
    await dueSnapshots({} as Env, now, dflt.db);
    expect(dflt.limits).toEqual([BATCH_SIZES['lens-snapshots']]);

    const explicit = fakeDb([[]]);
    await dueSnapshots({} as Env, now, explicit.db, { batchSize: 3 });
    expect(explicit.limits).toEqual([3]);
  });

  it('regression: owingTenantsQuery binds its LIMIT to BATCH_SIZES when no limit is given', () => {
    const { params } = owingTenantsQuery(sqlDb, periods, now, []).toSQL();
    expect(params).toContain(BATCH_SIZES['lens-snapshots']);
  });
});

describe('dueSnapshots per-capture isolation', () => {
  it('regression: a throwing lens capture is reported with its tenant/lens/period, the other lenses still capture, the tenant is backed off', async () => {
    vi.mocked(computeEngineeringInsights).mockRejectedValue(new Error('engineering blew up'));
    const { db } = fakeDb([[{ id: 9 }], []]);

    const r = await dueSnapshots({} as Env, now, db);

    expect(r.failedTenants).toBe(1);
    expect(r.captured).toBe(periods.length * (SNAPSHOTABLE_LENSES.length - 1));
    expect(reportCaughtError).toHaveBeenCalledTimes(periods.length);
    expect(vi.mocked(reportCaughtError).mock.calls[0]![1]).toMatchObject({
      source: 'application/reports/lensSnapshots.ts',
      operation: 'dueSnapshots',
      context: { details: { tenantId: 9, lens: 'engineering' } },
    });
  });
});
