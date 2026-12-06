import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Db } from '../../infrastructure/database/connection';
import type { Env } from '../../env';

const mocks = vi.hoisted(() => ({ chase: vi.fn(), report: vi.fn() }));

vi.mock('../observability/caughtErrorReporter', () => ({ reportCaughtError: mocks.report }));
vi.mock('./receivables', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./receivables')>()),
  chaseInvoice: mocks.chase,
}));

import { runCollectionsSweep } from './collectionsLadder';
import { BATCH_SIZES } from '../operations/batchSizes';

const NOW = new Date('2026-10-17T12:00:00Z');
const DAY = 86_400_000;

const invoice = (reference: string) => ({
  tenantId: 3, reference, customerName: 'Acme', amount: '100', paidAmount: '0', currency: 'USD',
  dueAt: new Date(NOW.getTime() - 5 * DAY), collectionMode: 'auto', sentTo: 'ap@acme.test',
});

/** FIFO of select results; every builder method chains, awaiting settles. `limits` records `.limit(n)`. */
function fakeDb(results: unknown[][]) {
  const queue = [...results];
  const limits: number[] = [];
  const db = {
    select: () => {
      const rows = queue.shift() ?? [];
      const chain: Record<string, unknown> = {};
      for (const m of ['from', 'where', 'orderBy', 'innerJoin']) chain[m] = () => chain;
      chain.limit = (n: number) => { limits.push(n); return chain; };
      chain.then = (resolve: (v: unknown) => unknown, reject?: (e: unknown) => unknown) => Promise.resolve(rows).then(resolve, reject);
      return chain;
    },
  } as unknown as Db;
  return { db, limits };
}

beforeEach(() => {
  mocks.chase.mockReset();
  mocks.report.mockClear();
});

describe('runCollectionsSweep batch size', () => {
  it('regression: runCollectionsSweep stops at an explicit batchSize and reports the rest as skipped', async () => {
    mocks.chase.mockResolvedValue({ recorded: true, outcome: 'sent' });
    const { db, limits } = fakeDb([[invoice('A'), invoice('B'), invoice('C')], [], []]);

    const r = await runCollectionsSweep({} as Env, db, NOW, { batchSize: 2 });

    expect(limits[0]).toBe(3); // batchSize + 1, to detect truncation
    expect(r).toMatchObject({ examined: 2, skipped: 1, sent: 2 });
    expect(mocks.chase).toHaveBeenCalledTimes(2);
  });

  it('regression: runCollectionsSweep defaults its pass size to BATCH_SIZES["collections"]', async () => {
    const { db, limits } = fakeDb([[]]);
    await runCollectionsSweep({} as Env, db, NOW);
    expect(limits[0]).toBe(BATCH_SIZES['collections'] + 1);
  });
});

describe('runCollectionsSweep per-invoice isolation', () => {
  it('regression: a throwing chase is counted failed, reported as a warning with its rung, and the next invoice is still chased', async () => {
    mocks.chase
      .mockRejectedValueOnce(new Error('mail down'))
      .mockResolvedValueOnce({ recorded: true, outcome: 'sent' });
    const { db } = fakeDb([[invoice('A'), invoice('B')], [], []]);

    const r = await runCollectionsSweep({} as Env, db, NOW);

    expect(r).toMatchObject({ examined: 2, sent: 1, failed: 1 });
    expect(mocks.report).toHaveBeenCalledTimes(1);
    expect(mocks.report.mock.calls[0]![1]).toMatchObject({
      source: 'application/finance/collectionsLadder.ts',
      operation: 'runCollectionsSweep',
      level: 'warning',
      context: { tenantId: 3, invoiceRef: 'A', step: 1 },
    });
  });
});
