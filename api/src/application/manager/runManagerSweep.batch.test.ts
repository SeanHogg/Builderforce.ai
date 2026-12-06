/**
 * O8 — the manager sweep's per-tick project window is its operation's `batchSize`. The exported
 * `MAX_PROJECTS_PER_TICK` stays (other tests read it) but is the BATCH_SIZES entry, not a second number.
 */
import { describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({ limits: [] as number[] }));

vi.mock('../../buildRuntimeService', () => ({ buildRuntimeService: () => ({}) }));
vi.mock('../../infrastructure/database/connection', async (orig) => ({
  ...(await orig<Record<string, unknown>>()),
  buildDatabase: () => {
    const chain: Record<string, unknown> = {};
    const pass = () => chain;
    chain.from = pass; chain.innerJoin = pass; chain.where = pass; chain.orderBy = pass;
    chain.limit = async (n: number) => { h.limits.push(n); return []; };
    return { select: () => chain };
  },
}));

import { MAX_PROJECTS_PER_TICK, runManagerSweep } from './runManagerSweep';
import { createTickDispatchBudget } from '../runtime/tickDispatchBudget';
import { BATCH_SIZES } from '../operations/batchSizes';

describe('runManagerSweep batch size', () => {
  it('regression: MAX_PROJECTS_PER_TICK is the manager entry of BATCH_SIZES, not its own number', () => {
    expect(MAX_PROJECTS_PER_TICK).toBe(BATCH_SIZES['manager']);
  });

  it('regression: the sweep selects at most the explicit batchSize projects', async () => {
    h.limits = [];
    await runManagerSweep({} as never, createTickDispatchBudget(), { batchSize: 9 });
    expect(h.limits).toEqual([9]);
  });

  it('regression: with no option the sweep selects MAX_PROJECTS_PER_TICK projects', async () => {
    h.limits = [];
    await runManagerSweep({} as never, createTickDispatchBudget());
    expect(h.limits).toEqual([MAX_PROJECTS_PER_TICK]);
  });
});
