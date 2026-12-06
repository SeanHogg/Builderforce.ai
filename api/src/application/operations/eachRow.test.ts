import { beforeEach, describe, expect, it, vi } from 'vitest';

const report = vi.hoisted(() => vi.fn());
vi.mock('../observability/caughtErrorReporter', () => ({ reportCaughtError: report }));

import { eachRow } from './eachRow';

const OPTIONS = { source: 'application/x/y.ts', operation: 'sweep' };

beforeEach(() => report.mockReset());

describe('eachRow', () => {
  it('handles every row in order and tallies them', async () => {
    const seen: number[] = [];
    const tally = await eachRow([1, 2, 3], OPTIONS, async (row) => { seen.push(row); });
    expect(seen).toEqual([1, 2, 3]);
    expect(tally).toEqual({ processed: 3, failed: 0 });
    expect(report).not.toHaveBeenCalled();
  });

  it('regression: one throwing row is reported with its context and does not stop the rest', async () => {
    const seen: number[] = [];
    const tally = await eachRow([1, 2, 3], { ...OPTIONS, describe: (row) => ({ row }), level: 'warning' }, async (row) => {
      if (row === 2) throw new Error('bad row');
      seen.push(row);
    });
    expect(seen).toEqual([1, 3]);
    expect(tally).toEqual({ processed: 2, failed: 1 });
    expect(report).toHaveBeenCalledTimes(1);
    expect(report).toHaveBeenCalledWith(expect.any(Error), { source: OPTIONS.source, operation: 'sweep', level: 'warning', context: { row: 2 } });
  });

  it('passes the index and handles an empty list', async () => {
    const indexes: number[] = [];
    await eachRow(['a', 'b'], OPTIONS, async (_row, index) => { indexes.push(index); });
    expect(indexes).toEqual([0, 1]);
    expect(await eachRow([], OPTIONS, async () => { throw new Error('never'); })).toEqual({ processed: 0, failed: 0 });
  });
});
