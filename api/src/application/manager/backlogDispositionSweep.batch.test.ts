import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  pass: vi.fn(),
  report: vi.fn(),
}));

vi.mock('./backlogDispositionPass', () => ({ runBacklogDispositionPass: mocks.pass }));
vi.mock('../observability/caughtErrorReporter', () => ({ reportCaughtError: mocks.report }));

import { runBacklogDispositionSweep } from './backlogDispositionSweep';
import { BATCH_SIZES } from '../operations/batchSizes';

/** Fake Db: the distinct-tenant select honours `limit`; the count select answers `total`. */
function fakeDb(tenantIds: number[], total = tenantIds.length) {
  const limits: number[] = [];
  const db = {
    selectDistinct: () => ({
      from: () => ({
        orderBy: () => ({
          limit: async (n: number) => { limits.push(n); return tenantIds.slice(0, n).map((tenantId) => ({ tenantId })); },
        }),
      }),
    }),
    select: () => ({ from: async () => [{ n: total }] }),
  };
  return { db: db as never, limits };
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.pass.mockResolvedValue({ considered: 2, written: 1 });
});

describe('backlog disposition sweep batching', () => {
  it('regression: the sweep stops at an explicit batchSize and reports the rest as pending', async () => {
    const { db } = fakeDb([1, 2, 3, 4, 5], 5);
    const r = await runBacklogDispositionSweep(db, { batchSize: 3 });
    expect(mocks.pass).toHaveBeenCalledTimes(3);
    expect(r).toEqual({ tenants: 3, considered: 6, written: 3, pending: 2 });
  });

  it('regression: with no option the sweep defaults to the backlog-disposition entry of BATCH_SIZES', async () => {
    const { db, limits } = fakeDb([1]);
    await runBacklogDispositionSweep(db);
    expect(limits).toEqual([BATCH_SIZES['backlog-disposition'] + 1]);
  });

  it('reports nothing pending when every workspace fits the batch', async () => {
    const { db } = fakeDb([1, 2]);
    const r = await runBacklogDispositionSweep(db, { batchSize: 5 });
    expect(r.pending).toBe(0);
  });

  it('regression: backlog sweep isolates a throwing workspace and reports it, the rest are refreshed', async () => {
    mocks.pass.mockImplementation(async (_db: unknown, { tenantId }: { tenantId: number }) => {
      if (tenantId === 1) throw new Error('boom');
      return { considered: 2, written: 1 };
    });
    const { db } = fakeDb([1, 2]);
    const r = await runBacklogDispositionSweep(db);
    expect(r.tenants).toBe(1);
    expect(mocks.report).toHaveBeenCalledTimes(1);
    expect(mocks.report.mock.calls[0]![1]).toMatchObject({
      source: 'application/manager/backlogDispositionSweep.ts',
      context: { tenantId: 1 },
    });
  });
});
