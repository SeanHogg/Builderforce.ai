import { describe, expect, it, vi } from 'vitest';
import { runTriggerSweep } from './runTriggerSweep';
import { BATCH_SIZES } from '../operations/batchSizes';

vi.mock('../activity/activityLog', () => ({ recordActivity: vi.fn(async () => {}) }));

/** Same fake shape as `runTriggerSweep.test.ts`; `limits` records every `.limit(n)`. */
function fakeDb(sessions: unknown[]) {
  const limits: number[] = [];
  const reader = (rows: unknown[]) => {
    const chain: Record<string, unknown> = {};
    for (const method of ['from', 'innerJoin', 'where']) chain[method] = () => chain;
    chain.limit = async (n: number) => { limits.push(n); return rows; };
    return chain;
  };
  return {
    limits,
    selectDistinct: () => reader(sessions),
    select: () => reader([]),
    execute: async () => ({ rowCount: 0 }),
  };
}

const boards = (n: number) => Array.from({ length: n }, (_, i) => ({ id: `s${i}`, tenantId: 1, title: `Board ${i}` }));

describe('runTriggerSweep batch size', () => {
  it('regression: runTriggerSweep stops at an explicit batchSize and reports the rest as skipped', async () => {
    const db = fakeDb(boards(4));
    const result = await runTriggerSweep({} as never, db as never, { batchSize: 3 });
    expect(db.limits[0]).toBe(4); // batchSize + 1
    expect(result.skipped).toBe(1);
  });

  it('regression: runTriggerSweep defaults its board ceiling to BATCH_SIZES["canvas-triggers"]', async () => {
    const db = fakeDb([]);
    await runTriggerSweep({} as never, db as never);
    expect(db.limits[0]).toBe(BATCH_SIZES['canvas-triggers'] + 1);
  });
});
