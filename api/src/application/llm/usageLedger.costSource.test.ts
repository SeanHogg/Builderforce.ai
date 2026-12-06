/**
 * The ledger prices a row with THE router lookup (`priceForUsage`) and says when it could
 * not (`cost_source`) — COM-G031 (tiered + direct-vendor pricing) and COM-G032 (a catalog
 * outage is "unpriced", not "free").
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { priceBookFromPrices } from '@builderforce/model-catalog';

const h = vi.hoisted(() => ({
  book: undefined as unknown as () => Promise<unknown>,
  reported: [] as Array<{ error: unknown; ctx: { source: string; operation: string } }>,
}));
vi.mock('./catalogView', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./catalogView')>()),
  loadPriceBook: () => h.book(),
}));
vi.mock('../observability/caughtErrorReporter', () => ({
  reportCaughtError: (error: unknown, ctx: { source: string; operation: string }) => { h.reported.push({ error, ctx }); },
}));

import { computeCostMillicents, writeUsageRow, type RecordUsageRow } from './usageLedger';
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
const usageOf = (promptTokens: number) => ({ promptTokens, completionTokens: 1_000, totalTokens: promptTokens + 1_000 });
const rowFor = (model: string, promptTokens: number, extra: Partial<RecordUsageRow> = {}): RecordUsageRow =>
  ({ tenantId: 1, userId: null, llmProduct: 'chat', model, usage: usageOf(promptTokens), ...extra }) as RecordUsageRow;

beforeEach(() => {
  h.reported.length = 0;
  h.book = async () => priceBookFromPrices([]);
});

describe('regression: the ledger records the TIERED price (COM-G031)', () => {
  it('a long-context call is recorded at the above-boundary rate, not the flat one', async () => {
    h.book = async () => priceBookFromPrices([['google/gemini-2.5-pro', { input: 1.25 / 1e6, output: 10 / 1e6 }]]);
    const { db, rows } = fakeDb();
    await writeUsageRow(db, env, rowFor('google/gemini-2.5-pro', 300_000));
    const tiered = computeCostMillicents({ prompt: 2.5 / 1e6, completion: 15 / 1e6 }, usageOf(300_000));
    const flat = computeCostMillicents({ prompt: 1.25 / 1e6, completion: 10 / 1e6 }, usageOf(300_000));
    expect(rows[0]?.costUsdMillicents).toBe(tiered);
    expect(tiered).toBeGreaterThan(flat);
    expect(rows[0]?.costSource).toBe('estimated');
  });

  it('a short call under the boundary stays at the flat rate', async () => {
    h.book = async () => priceBookFromPrices([['google/gemini-2.5-pro', { input: 1.25 / 1e6, output: 10 / 1e6 }]]);
    const { db, rows } = fakeDb();
    await writeUsageRow(db, env, rowFor('google/gemini-2.5-pro', 50_000));
    expect(rows[0]?.costUsdMillicents).toBe(computeCostMillicents({ prompt: 1.25 / 1e6, completion: 10 / 1e6 }, usageOf(50_000)));
  });

  it('a platform-funded direct-vendor row is priced from the catalog, not $0', async () => {
    h.book = async () => priceBookFromPrices([['qwen/qwen4-35b-a3b', { input: 1e-6, output: 2e-6 }]]);
    const { db, rows } = fakeDb();
    await writeUsageRow(db, env, rowFor('direct/qwen/qwen4-35b-a3b', 10_000));
    expect(rows[0]?.costUsdMillicents).toBe(computeCostMillicents({ prompt: 1e-6, completion: 2e-6 }, usageOf(10_000)));
    expect(rows[0]?.costUsdMillicents).toBeGreaterThan(0);
    expect(rows[0]?.costSource).toBe('estimated');
  });
});

describe('regression: a catalog outage writes the row flagged unpriced (COM-G032)', () => {
  it('flags the row and reports the error when the price book cannot be read', async () => {
    const outage = new Error('catalog down');
    h.book = async () => { throw outage; };
    const { db, rows } = fakeDb();
    await writeUsageRow(db, env, rowFor('acme/paid-model-x', 10_000));
    expect(rows[0]?.costUsdMillicents).toBe(0);
    expect(rows[0]?.costSource).toBe('unpriced');
    expect(h.reported.some((r) => r.error === outage && r.ctx.operation === 'writeUsageRow.pricing')).toBe(true);
  });

  it('flags the row when the catalog is empty (the outage fallback book)', async () => {
    const { db, rows } = fakeDb();
    await writeUsageRow(db, env, rowFor('acme/paid-model-x', 10_000));
    expect(rows[0]?.costSource).toBe('unpriced');
  });

  it('never flags a BYO row (its tokens carry no platform cost) or a :free model', async () => {
    const { db, rows } = fakeDb();
    await writeUsageRow(db, env, rowFor('acme/paid-model-x', 10_000, { byo: true }));
    await writeUsageRow(db, env, rowFor('acme/model:free', 10_000));
    expect(rows[0]?.costSource).toBeNull();
    expect(rows[1]?.costSource).toBe('estimated');
  });
});
