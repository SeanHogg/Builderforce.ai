/**
 * O8 — the merge sweep's per-tick project window is its operation's `batchSize`, not a file constant.
 */
import { describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({ limits: [] as number[] }));

vi.mock('./grantedMergeCohort', () => ({
  runGrantedMerges: vi.fn(async () => ({ considered: 0, merged: 0, held: 0, voided: 0 })),
}));
vi.mock('../../buildRuntimeService', () => ({ buildRuntimeService: () => ({}) }));
vi.mock('../../infrastructure/database/connection', async (orig) => ({
  ...(await orig<Record<string, unknown>>()),
  buildDatabase: () => {
    const chain: Record<string, unknown> = {};
    const pass = () => chain;
    chain.from = pass; chain.innerJoin = pass; chain.where = pass; chain.groupBy = pass; chain.orderBy = pass;
    chain.limit = async (n: number) => { h.limits.push(n); return []; };
    return { select: () => chain };
  },
}));

import { runPrMergeSweep } from './prMergeSweep';
import * as prMergeSweep from './prMergeSweep';
import { createTickDispatchBudget } from '../runtime/tickDispatchBudget';
import { BATCH_SIZES } from '../operations/batchSizes';

describe('prMergeSweep batch size', () => {
  it('regression: the sweep selects at most the explicit batchSize projects', async () => {
    h.limits = [];
    await runPrMergeSweep({} as never, createTickDispatchBudget(), { batchSize: 7 });
    expect(h.limits).toEqual([7]);
  });

  it('regression: with no option the sweep defaults to the pr-merge entry of BATCH_SIZES', async () => {
    h.limits = [];
    await runPrMergeSweep({} as never, createTickDispatchBudget());
    expect(h.limits).toEqual([BATCH_SIZES['pr-merge']]);
  });

  it('regression: the file no longer exports its own MAX_PROJECTS_PER_TICK', () => {
    expect('MAX_PROJECTS_PER_TICK' in prMergeSweep).toBe(false);
  });
});
