/**
 * Media (image, video, voice) is not priced by tokens: its row carries the REAL vendor
 * cost (`costUsdMillicentsOverride`), which the writer records verbatim.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { priceBookFromPrices } from '@builderforce/model-catalog';

const h = vi.hoisted(() => ({ book: undefined as unknown as () => Promise<unknown> }));
vi.mock('./catalogView', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./catalogView')>()),
  loadPriceBook: () => h.book(),
}));
vi.mock('../observability/caughtErrorReporter', () => ({ reportCaughtError: () => undefined }));

import { writeUsageRow, type RecordUsageRow } from './usageLedger';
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

const mediaRow = (extra: Partial<RecordUsageRow> = {}): RecordUsageRow => ({
  tenantId: 1, userId: null, llmProduct: 'builderforceImagePro', model: 'flux-kontext-pro',
  usage: { promptTokens: 0, completionTokens: 0, totalTokens: 0 }, ...extra,
});

beforeEach(() => { h.book = async () => priceBookFromPrices([]); });

describe('regression: media rows record real cost_usd_millicents, not placeholder tokens', () => {
  it('records the override verbatim with zero tokens, and is not flagged unpriced', async () => {
    const { db, rows } = fakeDb();
    await writeUsageRow(db, {} as Env, mediaRow({ costUsdMillicentsOverride: 4_000 }));
    expect(rows[0]?.costUsdMillicents).toBe(4_000);
    expect(rows[0]?.totalTokens).toBe(0);
    expect(rows[0]?.costSource).toBe('estimated');
  });

  it('a free-tier media row records zero cost, still as an estimated (known) price', async () => {
    const { db, rows } = fakeDb();
    await writeUsageRow(db, {} as Env, mediaRow({ costUsdMillicentsOverride: 0 }));
    expect(rows[0]?.costUsdMillicents).toBe(0);
    expect(rows[0]?.costSource).toBe('estimated');
  });

  it('rounds a fractional override and never records a negative or non-finite one', async () => {
    const { db, rows } = fakeDb();
    await writeUsageRow(db, {} as Env, mediaRow({ costUsdMillicentsOverride: 12.6 }));
    await writeUsageRow(db, {} as Env, mediaRow({ costUsdMillicentsOverride: -5 }));
    await writeUsageRow(db, {} as Env, mediaRow({ costUsdMillicentsOverride: Number.NaN }));
    expect(rows[0]?.costUsdMillicents).toBe(13);
    expect(rows[1]?.costUsdMillicents).toBe(0);
    // NaN is no override at all: the token path prices it (an empty catalog: unpriced, zero).
    expect(rows[2]?.costUsdMillicents).toBe(0);
    expect(rows[2]?.costSource).toBe('unpriced');
  });
});
