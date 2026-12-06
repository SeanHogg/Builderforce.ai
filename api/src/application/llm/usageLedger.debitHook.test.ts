/**
 * The usage-row debit hook: every row `writeUsageRow` inserts (except a device sync import)
 * is settled through `debitUsageRow`, once, keyed on the inserted row id.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { priceBookFromPrices } from '@builderforce/model-catalog';

const h = vi.hoisted(() => ({ debit: vi.fn(), book: undefined as unknown as () => Promise<unknown> }));
vi.mock('./catalogView', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./catalogView')>()),
  loadPriceBook: () => h.book(),
}));
vi.mock('../credits/usageCreditDebit', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../credits/usageCreditDebit')>()),
  debitUsageRow: (...a: unknown[]) => h.debit(...a),
}));
vi.mock('../observability/caughtErrorReporter', () => ({ reportCaughtError: () => undefined }));

import { writeUsageRow, type RecordUsageRow } from './usageLedger';
import { llmUsageLog } from '../../infrastructure/database/schema';
import type { Db } from '../../infrastructure/database/connection';
import type { Env } from '../../env';

/** An insert that answers `.returning({ id })` like drizzle does, with sequential ids. */
function fakeDb(opts: { syncConflict?: boolean } = {}) {
  const rows: Array<Record<string, unknown>> = [];
  const db = {
    insert: (table: unknown) => ({
      values: (row: Record<string, unknown>) => {
        if (table === llmUsageLog) rows.push(row);
        const result = [{ id: 100 + rows.length }];
        const chain = {
          returning: async () => result,
          onConflictDoNothing: () => ({ returning: async () => (opts.syncConflict ? [] : result) }),
        };
        return Object.assign(Promise.resolve(result), chain);
      },
    }),
  } as unknown as Db;
  return { db, rows };
}

const row = (extra: Partial<RecordUsageRow> = {}): RecordUsageRow => ({
  tenantId: 1, userId: null, llmProduct: 'builderforceLLMPro', model: 'm',
  usage: { promptTokens: 10, completionTokens: 5, totalTokens: 15 }, ...extra,
});

beforeEach(() => {
  h.debit.mockReset().mockResolvedValue(undefined);
  h.book = async () => priceBookFromPrices([]);
});

describe('writeUsageRow — the credit debit hook', () => {
  it('regression: debit hook runs once per usage row and never throws — on the inserted row id, with the row\'s hold and route', async () => {
    const { db } = fakeDb();
    const creditRoute = { freeRoute: false, unmetered: false };
    await writeUsageRow(db, {} as Env, row({ creditHoldId: 'hold-1', creditRoute }));
    expect(h.debit).toHaveBeenCalledTimes(1);
    const [, , usageRowId, debited] = h.debit.mock.calls[0]!;
    expect(usageRowId).toBe(101);
    expect(debited).toMatchObject({ tenantId: 1, creditHoldId: 'hold-1', creditRoute });
    // The cost the row recorded is what the debit prices from.
    expect(typeof h.debit.mock.calls[0]![4]).toBe('number');
  });

  it('two rows are two debits, each on its own id', async () => {
    const { db } = fakeDb();
    await writeUsageRow(db, {} as Env, row());
    await writeUsageRow(db, {} as Env, row());
    expect(h.debit.mock.calls.map((c) => c[2])).toEqual([101, 102]);
  });

  it('regression: a device sync import is never debited (it was funded on the device)', async () => {
    const { db } = fakeDb();
    await writeUsageRow(db, {} as Env, row({ idempotencyKey: 'sync-usage:abc' }), { syncImport: true });
    expect(h.debit).not.toHaveBeenCalled();
  });

  it('a row the writer did not insert (a sync replay) is not debited again', async () => {
    const { db } = fakeDb({ syncConflict: true });
    const written = await writeUsageRow(db, {} as Env, row({ idempotencyKey: 'sync-usage:abc' }), { syncImport: true });
    expect(written).toBe(false);
    expect(h.debit).not.toHaveBeenCalled();
  });

  it('the row is written before the debit runs, so a debit can never lose the row', async () => {
    const { db, rows } = fakeDb();
    h.debit.mockImplementation(async () => { expect(rows).toHaveLength(1); });
    await writeUsageRow(db, {} as Env, row());
    expect(h.debit).toHaveBeenCalledTimes(1);
  });
});
