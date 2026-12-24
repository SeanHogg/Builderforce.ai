/**
 * The ledger hands the cached daily-cap totals the SAME cost facts it wrote the row with,
 * so an operator-free row (a FREE-tier pool model at a known $0) adds nothing to the
 * cached total — the increment and the SQL window sum apply one rule.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { priceBookFromPrices } from '@builderforce/model-catalog';

const h = vi.hoisted(() => ({
  book: undefined as unknown as () => Promise<unknown>,
  added: [] as unknown[],
}));
vi.mock('./catalogView', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./catalogView')>()),
  loadPriceBook: () => h.book(),
}));
vi.mock('./tokenUsage', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./tokenUsage')>()),
  addUsageToTenantTotals: async (_env: unknown, _tenantId: unknown, r: unknown) => { h.added.push(r); },
}));
vi.mock('../observability/caughtErrorReporter', () => ({ reportCaughtError: () => undefined }));

import { writeUsageRow, type RecordUsageRow } from './usageLedger';
import { textTokenWeightOf, type UsageRowContribution } from './tokenUsage';
import { llmUsageLog } from '../../infrastructure/database/schema';
import type { Db } from '../../infrastructure/database/connection';
import type { Env } from '../../env';

function fakeDb() {
  const rows: Array<Record<string, unknown>> = [];
  const db = {
    insert: (table: unknown) => ({
      values: (row: Record<string, unknown>) => {
        if (table === llmUsageLog) rows.push(row);
        return Promise.resolve([{ id: rows.length }]);
      },
    }),
  } as unknown as Db;
  return { db, rows };
}

const env = {} as Env;
const rowFor = (model: string, extra: Partial<RecordUsageRow> = {}): RecordUsageRow =>
  ({ tenantId: 1, userId: null, llmProduct: 'builderforceLLM', model, usage: { promptTokens: 50_000, completionTokens: 8_000, totalTokens: 58_000 }, ...extra }) as RecordUsageRow;
const lastAdded = () => h.added.at(-1) as UsageRowContribution;

beforeEach(() => {
  h.added.length = 0;
  h.book = async () => priceBookFromPrices([['acme/paid-model-x', { input: 1e-6, output: 2e-6 }]]);
});

describe('writeUsageRow → cached daily-cap totals', () => {
  it('regression: an operator-free row does not increment the cached daily totals', async () => {
    const { db, rows } = fakeDb();
    await writeUsageRow(db, env, rowFor('acme/model:free'));
    expect(rows[0]).toMatchObject({ costUsdMillicents: 0, costSource: 'estimated' });
    expect(lastAdded()).toMatchObject({ costUsdMillicents: 0, costSource: 'estimated', paidOverflow: false, premium: false, byo: false });
    expect(textTokenWeightOf(lastAdded())).toBe(0);
  });

  it('regression: an operator-paid row still increments them', async () => {
    const { db } = fakeDb();
    await writeUsageRow(db, env, rowFor('acme/paid-model-x'));
    expect(lastAdded().costUsdMillicents).toBeGreaterThan(0);
    expect(textTokenWeightOf(lastAdded())).toBe(58_000);
  });

  it('a $0 row on the paid-overflow path still counts', async () => {
    const { db } = fakeDb();
    await writeUsageRow(db, env, rowFor('acme/model:free', { paidOverflow: true }));
    expect(lastAdded().paidOverflow).toBe(true);
    expect(textTokenWeightOf(lastAdded())).toBe(58_000);
  });

  it('an unpriced row (catalog outage) still counts', async () => {
    h.book = async () => { throw new Error('catalog down'); };
    const { db } = fakeDb();
    await writeUsageRow(db, env, rowFor('acme/paid-model-x'));
    expect(lastAdded().costSource).toBe('unpriced');
    expect(textTokenWeightOf(lastAdded())).toBe(58_000);
  });
});
