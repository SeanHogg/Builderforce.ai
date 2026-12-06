/**
 * THE BILLING SWEEP READS ONE PAGE WITH ONE QUERY.
 *
 * `runExtensionBillingSweep` used to select the due install ids and then re-read each
 * install (joined to its package and buyer) inside `closeMeteredPeriod`: one query per
 * row. It now loads the whole page in a single joined read and hands each row to the
 * close. These tests count the reads through a fake `db`.
 */

import { beforeEach, describe, expect, it, vi } from 'vitest';

const invalidateInstalls = vi.hoisted(() => vi.fn(async (_env: unknown, _tenantId: number) => undefined));

vi.mock('./extensionRepository', () => ({ invalidateInstalls }));
vi.mock('./extensionPlans', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./extensionPlans')>()),
  // No plan on the install: the close takes the "de-metered plan" branch, which moves the
  // watermark and bills nothing, so no payment provider or ledger is involved.
  packagePricing: vi.fn(async () => ({ plans: [], currency: 'usd', catalogItemId: null })),
}));

import { closeMeteredPeriod, runExtensionBillingSweep, setSubscriptionState } from './extensionBilling';

function loadedRow(id: string, tenantId: number) {
  return {
    install: { id, tenantId, subscriptionState: 'active', planCode: 'p', meteredSince: new Date(0) },
    pkg: { id: `pkg-${id}`, name: 'Pkg', slug: 'pkg', tenantId: 99 },
    version: { id: `ver-${id}` },
    buyer: { id: tenantId, externalCustomerId: null },
  };
}

function fakeDb(selectRows: unknown[], updateReturning: unknown[] = []) {
  const counts = { selects: 0, updates: 0 };
  const db = {
    select: () => {
      counts.selects += 1;
      const chain: Record<string, unknown> = {};
      for (const m of ['from', 'innerJoin', 'where', 'orderBy']) chain[m] = () => chain;
      chain.limit = async () => selectRows;
      return chain;
    },
    update: () => {
      counts.updates += 1;
      const chain: Record<string, unknown> = {};
      chain.set = () => chain;
      chain.where = () => chain;
      chain.returning = async () => updateReturning;
      // Awaiting the chain directly (the watermark move) resolves too.
      chain.then = (resolve: (v: unknown) => void) => resolve(undefined);
      return chain;
    },
  };
  return { db: db as never, counts };
}

beforeEach(() => {
  invalidateInstalls.mockClear();
});

describe('runExtensionBillingSweep', () => {
  it('regression: reads one page of due installs with ONE query, however many rows it holds', async () => {
    const rows = Array.from({ length: 12 }, (_, i) => loadedRow(`inst-${i}`, 100 + i));
    const { db, counts } = fakeDb(rows);

    const result = await runExtensionBillingSweep({} as never, Date.now(), { db });

    expect(counts.selects).toBe(1);
    expect(result.considered).toBe(12);
    // Each close moved its watermark: one update per row, no extra reads.
    expect(counts.updates).toBe(12);
  });

  it('regression: an empty page costs one query and closes nothing', async () => {
    const { db, counts } = fakeDb([]);
    const result = await runExtensionBillingSweep({} as never, Date.now(), { db });
    expect(counts.selects).toBe(1);
    expect(result).toEqual({ considered: 0, closed: 0, billedCents: 0, uninvoiced: 0 });
  });
});

describe('closeMeteredPeriod', () => {
  it('still addresses one install with a single read, and null when it is gone', async () => {
    const found = fakeDb([loadedRow('inst-1', 7)]);
    expect(await closeMeteredPeriod(found.db, {} as never, 'inst-1')).toMatchObject({ installId: 'inst-1', billed: false });
    expect(found.counts.selects).toBe(1);

    const missing = fakeDb([]);
    expect(await closeMeteredPeriod(missing.db, {} as never, 'nope')).toBeNull();
  });
});

describe('setSubscriptionState', () => {
  it('regression: invalidates each affected tenant once, and returns the row count', async () => {
    const { db } = fakeDb([], [
      { id: 'a', tenantId: 1 },
      { id: 'b', tenantId: 1 },
      { id: 'c', tenantId: 2 },
    ]);
    const n = await setSubscriptionState(db, {} as never, { subscriptionRef: 'sub_1', state: 'past_due' });
    expect(n).toBe(3);
    expect(invalidateInstalls.mock.calls.map((c) => c[1]).sort()).toEqual([1, 2]);
  });
});
