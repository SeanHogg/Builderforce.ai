import { describe, expect, it, vi } from 'vitest';
import type { Db } from '../../infrastructure/database/connection';
import type { Env } from '../../env';
import { BATCH_SIZES } from '../operations/batchSizes';
import { newRunAnomalyIssues, runAnomalyAlertMessage, runRunAnomalyNotifySweep } from './runAnomalyNotify';
import type { RunAnomalyIssue } from './runAnomalyIssues';

const mocks = vi.hoisted(() => ({
  tenantIds: [] as number[],
  pageLimits: [] as number[],
  cursor: { at: 0 },
  lensTenants: [] as number[],
}));

// The distinct-tenant read is `.selectDistinct().from().where().orderBy().limit(n)`, served in order from `tenantIds`.
vi.mock('../shared/runTelemetryDatabase', () => ({
  runTelemetryDatabase: () => ({
    selectDistinct: () => ({
      from: () => ({
        where: () => ({
          orderBy: () => ({
            limit: async (n: number) => {
              mocks.pageLimits.push(n);
              const page = mocks.tenantIds.slice(mocks.cursor.at, mocks.cursor.at + n).map((tenantId) => ({ tenantId }));
              mocks.cursor.at += n;
              return page;
            },
          }),
        }),
      }),
    }),
  }),
}));
vi.mock('./runAnomalyInsights', () => ({
  getRunAnomalies: async (_db: unknown, _env: unknown, tenantId: number) => { mocks.lensTenants.push(tenantId); return { issues: [] }; },
}));

const issue = (over: Partial<RunAnomalyIssue> = {}): RunAnomalyIssue => ({
  metric: 'cost', runs: 2, sharePct: 5, excessCostUsd: 12.5, latestFlaggedAt: '2026-10-22T08:00:00.000Z',
  examples: [{ executionId: 41, taskId: 1, model: 'm', at: '2026-10-22T08:00:00.000Z', value: 9, typical: 0.5, score: 3 }],
  ...over,
});

describe('runRunAnomalyNotifySweep paging', () => {
  it('regression: the tenant read is bounded (.limit per page) and every tenant is still checked across pages', async () => {
    const total = BATCH_SIZES.SWEEP_PAGE_ROWS + 25;
    mocks.tenantIds = Array.from({ length: total }, (_, i) => i + 1);
    mocks.pageLimits.length = 0;
    mocks.lensTenants.length = 0;
    mocks.cursor.at = 0;

    const result = await runRunAnomalyNotifySweep({} as Env, {} as Db, Date.parse('2026-12-08T00:00:00Z'));

    expect(mocks.pageLimits).toEqual([BATCH_SIZES.SWEEP_PAGE_ROWS, BATCH_SIZES.SWEEP_PAGE_ROWS]);
    expect(result.tenants).toBe(total);
    expect(mocks.lensTenants).toEqual(mocks.tenantIds);
  });
});

describe('runAnomalyNotify', () => {
  it('keeps only issues with a flagged run newer than the last tick', () => {
    const since = Date.parse('2026-10-22T00:00:00Z');
    const fresh = newRunAnomalyIssues([issue(), issue({ metric: 'duration', latestFlaggedAt: '2026-10-20T00:00:00.000Z' })], since);
    expect(fresh.map((i) => i.metric)).toEqual(['cost']);
  });

  it('summarises each issue with its example runs and the estimated excess', () => {
    expect(runAnomalyAlertMessage([issue(), issue({ metric: 'toolFailures', runs: 1, examples: [], excessCostUsd: 0 })]))
      .toBe('Agent runs outside their normal range: cost (2 runs, e.g. #41; ≈$12.50 above typical); tool failures (1 run; ≈$0.00 above typical).');
  });
});
