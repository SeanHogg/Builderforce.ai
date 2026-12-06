/**
 * O8 — conduct's per-project ticket window is its operation's `batchSize`; the project window is the
 * merge sweep's fleet window. Neither is a file constant any more.
 */
import { describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({ limits: [] as number[] }));

vi.mock('../../buildRuntimeService', () => ({ buildRuntimeService: () => ({}) }));
vi.mock('./conductRotation', async (orig) => ({
  ...(await orig<Record<string, unknown>>()),
  loadRotationCursor: async () => 0,
  saveRotationCursor: async () => undefined,
  takeRotatingWindow: async (opts: { limit: number }) => { h.limits.push(opts.limit); return []; },
}));
vi.mock('../../infrastructure/database/connection', async (orig) => ({
  ...(await orig<Record<string, unknown>>()),
  buildDatabase: () => ({}),
}));

import * as prConductSweep from './prConductSweep';
import { loadReviewTickets, runPrConductSweep } from './prConductSweep';
import { createTickDispatchBudget } from '../runtime/tickDispatchBudget';
import { BATCH_SIZES } from '../operations/batchSizes';

describe('prConductSweep batch size', () => {
  it('regression: loadReviewTickets stops at an explicit limit', async () => {
    h.limits = [];
    await loadReviewTickets({} as never, 1, 2, 0, 3);
    expect(h.limits).toEqual([3]);
  });

  it('regression: loadReviewTickets defaults to the pr-conduct entry of BATCH_SIZES', async () => {
    h.limits = [];
    await loadReviewTickets({} as never, 1, 2);
    expect(h.limits).toEqual([BATCH_SIZES['pr-conduct']]);
  });

  it('regression: the sweep selects its projects from the fleet window, not the per-project ticket batch', async () => {
    h.limits = [];
    await runPrConductSweep({} as never, createTickDispatchBudget(), { batchSize: 3 });
    expect(h.limits).toEqual([BATCH_SIZES['pr-merge']]);
  });

  it('regression: the file no longer exports MAX_PR_ACTIONS_PER_RUN', () => {
    expect('MAX_PR_ACTIONS_PER_RUN' in prConductSweep).toBe(false);
  });
});
