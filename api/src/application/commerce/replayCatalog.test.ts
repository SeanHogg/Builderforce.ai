import { describe, expect, it } from 'vitest';
import type { Db } from '../../infrastructure/database/connection';
import {
  freeMonthlyFromCatalogBody,
  loadReplayCatalog,
  packsFromCatalogBody,
  replayCheckoutIdempotencyKey,
  replayPeriod,
  REPLAY_FREE_MONTHLY_UNITS,
  REPLAY_PACKS,
  REPLAY_RECORDINGS_DENOMINATION,
  REPLAY_UNIT_BYTES,
  SESSION_REPLAY_ADDON,
  SESSION_REPLAY_SLUG,
} from './replayCatalog';

describe('replayCatalog', () => {
  it('publishes the D4 ladder (units and cents)', () => {
    expect(REPLAY_PACKS.map((p) => [p.id, p.units, p.amountCents])).toEqual([
      ['p10k', 10_000, 4_000],
      ['p50k', 50_000, 14_000],
      ['p150k', 150_000, 24_000],
      ['p500k', 500_000, 65_000],
      ['p1m', 1_000_000, 120_000],
    ]);
    expect(SESSION_REPLAY_SLUG).toBe('session-replay');
    expect(SESSION_REPLAY_ADDON).toBe('session_replay');
    expect(REPLAY_FREE_MONTHLY_UNITS).toBe(5_000);
    expect(REPLAY_UNIT_BYTES).toBe(2_097_152);
    expect(REPLAY_RECORDINGS_DENOMINATION).toBe('replay_recordings');
  });

  it('keys the free allowance on the UTC calendar month', () => {
    expect(replayPeriod(new Date('2026-04-11T23:00:00Z'))).toBe('2026-04');
    expect(replayPeriod(new Date('2026-12-01T00:00:00Z'))).toBe('2026-12');
  });

  it('stamps checkout idempotency as tenant:pack:yyyy-mm-dd-hh UTC', () => {
    expect(replayCheckoutIdempotencyKey(7, 'p10k', new Date('2026-04-11T15:42:00Z')))
      .toBe('replay-pack:7:p10k:2026-04-11-15');
  });

  it('parses catalog body packs and ignores malformed rows', () => {
    expect(packsFromCatalogBody(null)).toBeNull();
    expect(packsFromCatalogBody({ packs: [] })).toBeNull();
    expect(packsFromCatalogBody({ packs: [{ id: 'p10k', units: 10_000, amountCents: 4_000 }, { id: 'bad' }] }))
      .toEqual([{ id: 'p10k', units: 10_000, amountCents: 4_000 }]);
    expect(freeMonthlyFromCatalogBody({ freeMonthlyUnits: 9_000 })).toBe(9_000);
    expect(freeMonthlyFromCatalogBody({})).toBe(REPLAY_FREE_MONTHLY_UNITS);
  });
});

describe('loadReplayCatalog', () => {
  function dbReturning(rows: unknown[]): Db {
    const chain = { from: () => chain, where: () => chain, limit: async () => rows };
    return { select: () => chain } as unknown as Db;
  }

  it('reads packs and the free allowance from the published listing body', async () => {
    const catalog = await loadReplayCatalog(undefined, dbReturning([{
      id: 'listing-1',
      body: {
        addon: 'session_replay',
        freeMonthlyUnits: 7_500,
        unitBytes: REPLAY_UNIT_BYTES,
        packs: [{ id: 'p10k', units: 10_000, amountCents: 3_900 }],
      },
    }]));
    expect(catalog).toEqual({
      listingId: 'listing-1',
      packs: [{ id: 'p10k', units: 10_000, amountCents: 3_900 }],
      freeMonthlyUnits: 7_500,
    });
  });

  it('falls back to the D4 ladder when the row is missing', async () => {
    const catalog = await loadReplayCatalog(undefined, dbReturning([]));
    expect(catalog).toEqual({ listingId: null, packs: REPLAY_PACKS, freeMonthlyUnits: REPLAY_FREE_MONTHLY_UNITS });
  });
});
