import { beforeEach, describe, expect, it, vi } from 'vitest';

const report = vi.hoisted(() => vi.fn());
vi.mock('../observability/caughtErrorReporter', () => ({ reportCaughtError: report }));

import { eachRow, reportedStep, STOP_ROWS } from './eachRow';

const OPTIONS = { source: 'application/x/y.ts', operation: 'sweep' };

beforeEach(() => report.mockReset());

describe('eachRow options', () => {
  it('regression: onError runs AFTER the failed row is reported, with the row, the error and its index', async () => {
    const order: string[] = [];
    report.mockImplementation(() => { order.push('reported'); });
    const tally = await eachRow(['a', 'b'], {
      ...OPTIONS,
      onError: (row, error, index) => { order.push(`onError:${row}:${(error as Error).message}:${index}`); },
    }, async (row) => { if (row === 'b') throw new Error('boom'); });
    expect(order).toEqual(['reported', 'onError:b:boom:1']);
    expect(tally).toEqual({ processed: 1, failed: 1 });
  });

  it('awaits an async onError before the next row starts', async () => {
    const seen: string[] = [];
    await eachRow([1, 2], {
      ...OPTIONS,
      onError: async () => { await Promise.resolve(); seen.push('failure-state-written'); },
    }, async (row) => {
      if (row === 1) throw new Error('x');
      seen.push('second-row');
    });
    expect(seen).toEqual(['failure-state-written', 'second-row']);
  });

  it('regression: a throwing onError is reported as <operation>.onError and never escapes', async () => {
    const tally = await eachRow([1, 2], { ...OPTIONS, onError: () => { throw new Error('hook down'); } }, async (row) => {
      if (row === 1) throw new Error('row');
    });
    expect(tally).toEqual({ processed: 1, failed: 1 });
    expect(report).toHaveBeenCalledTimes(2);
    expect(report).toHaveBeenLastCalledWith(expect.any(Error), { source: OPTIONS.source, operation: 'sweep.onError', level: 'warning' });
  });

  it('stopOnError ends the loop after the first failed row (the old break)', async () => {
    const seen: number[] = [];
    const tally = await eachRow([1, 2, 3], { ...OPTIONS, stopOnError: true }, async (row) => {
      seen.push(row);
      if (row === 2) throw new Error('stop');
    });
    expect(seen).toEqual([1, 2]);
    expect(tally).toEqual({ processed: 1, failed: 1 });
  });

  it('a handler returning STOP_ROWS ends the loop without a failure; returning early is a continue', async () => {
    const seen: number[] = [];
    const tally = await eachRow([1, 2, 3, 4], OPTIONS, async (row) => {
      if (row === 1) return; // continue
      seen.push(row);
      if (row === 3) return STOP_ROWS;
    });
    expect(seen).toEqual([2, 3]);
    expect(tally).toEqual({ processed: 3, failed: 0 });
    expect(report).not.toHaveBeenCalled();
  });

  it('an aborted signal stops further rows from starting', async () => {
    const signal = { aborted: false };
    const seen: number[] = [];
    await eachRow([1, 2, 3], { ...OPTIONS, signal }, async (row) => {
      seen.push(row);
      if (row === 2) signal.aborted = true;
    });
    expect(seen).toEqual([1, 2]);
  });

  it('runs up to `concurrency` rows at once and still isolates a failure', async () => {
    let inFlight = 0;
    let peak = 0;
    const tally = await eachRow([1, 2, 3, 4, 5, 6], { ...OPTIONS, concurrency: 3 }, async (row) => {
      inFlight += 1;
      peak = Math.max(peak, inFlight);
      await new Promise((resolve) => setTimeout(resolve, 5));
      inFlight -= 1;
      if (row === 4) throw new Error('one bad row');
    });
    expect(peak).toBe(3);
    expect(tally).toEqual({ processed: 5, failed: 1 });
    expect(report).toHaveBeenCalledTimes(1);
  });

  it('with a deadline, rows past it are not started and the tally carries started and notReached', async () => {
    const deadlineAt = Date.now() + 20;
    const tally = await eachRow([1, 2, 3, 4], { ...OPTIONS, deadlineAt }, async () => {
      await new Promise((resolve) => setTimeout(resolve, 30));
    });
    expect(tally.processed).toBe(1);
    expect(tally.started).toBe(1);
    expect(tally.notReached).toBe(3);
  });

  it('without a deadline the tally has exactly processed and failed', async () => {
    expect(await eachRow([1], OPTIONS, async () => undefined)).toEqual({ processed: 1, failed: 0 });
  });
});

describe('reportedStep', () => {
  it('returns the step result and reports nothing', async () => {
    expect(await reportedStep(OPTIONS, async () => 42, 0)).toBe(42);
    expect(report).not.toHaveBeenCalled();
  });

  it('regression: a failed step is reported (with level and context) and the fallback stands in', async () => {
    const result = await reportedStep({ ...OPTIONS, level: 'warning', context: { tenantId: 4 } }, async () => { throw new Error('down'); }, 'fallback');
    expect(result).toBe('fallback');
    expect(report).toHaveBeenCalledWith(expect.any(Error), { source: OPTIONS.source, operation: 'sweep', level: 'warning', context: { tenantId: 4 } });
  });
});
