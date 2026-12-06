/**
 * The prepaid balance's two additions: EXPIRY (a grant lapses, spends eat the
 * oldest-expiring first) and HOLDS (reserve, settle idempotently, release; a hold that
 * outlives its TTL stops counting on the next read). The database is doubled with
 * `fakeDb`, which answers statements in order; the cache is a pass-through.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeDb } from '../../../test/fakeDb';
import type { Db } from '../../infrastructure/database/connection';
import type { Env } from '../../env';

vi.mock('../../infrastructure/cache/readThroughCache', () => ({
  getOrSetCached: async (_env: unknown, _key: string, load: () => Promise<unknown>) => load(),
  invalidateCached: vi.fn(async () => undefined),
}));

import { prepaidBalance } from './prepaidBalance';
import { invalidateCached } from '../../infrastructure/cache/readThroughCache';

const env = {} as Env;
const wallet = prepaidBalance('comm_credits', 'test-comms');
const asDb = (db: ReturnType<typeof fakeDb>) => db as unknown as Db;

/** Flatten a drizzle `sql` template into its text (parameters as their values). */
function dump(q: unknown): string {
  const o = q as { queryChunks?: unknown[]; value?: unknown };
  if (Array.isArray(o.queryChunks)) return o.queryChunks.map((c) => (typeof c === 'string' ? c : dump(c))).join('');
  if (Array.isArray(o.value)) return o.value.join('');
  if (o.value !== undefined) return String(o.value);
  return String(q);
}

const aggregate = (total: string, expiring = '0', holds = '0') => [{ total, expiring, holds }];

beforeEach(() => vi.mocked(invalidateCached).mockClear());

describe('prepaidBalance — expiry', () => {
  it('credits a grant carrying its expiry and no expiry on a spend', async () => {
    const expiresAt = new Date('2027-06-01T00:00:00Z');
    const db = fakeDb([[{ id: 1 }], [{ id: 2 }]]);
    await wallet.credit(asDb(db), env, { tenantId: 7, amount: 100, reference: 'pay:1', memo: 'pack', expiresAt });
    await wallet.debit(asDb(db), env, { tenantId: 7, amount: 5, reference: 'use:1', memo: 'use', expiresAt });
    expect(db.calls[0]!.payload).toMatchObject({ entryKind: 'grant', amount: '100', expiresAt });
    expect(db.calls[1]!.payload).toMatchObject({ entryKind: 'spend', amount: '-5', expiresAt: null });
  });

  it('reads a plain SUM when nothing expires', async () => {
    const db = fakeDb([aggregate('42')]);
    expect(await wallet.balance(asDb(db), env, 7)).toBe(42);
    expect(db.calls).toHaveLength(1);
  });

  it('replays FIFO and excludes the expired remainder when an expiring grant exists', async () => {
    const db = fakeDb([
      aggregate('150', '2'),
      [
        { id: 1, amount: '100', reference: 'old', occurredAt: new Date('2025-01-01T00:00:00Z'), expiresAt: new Date('2026-01-01T00:00:00Z') },
        { id: 2, amount: '50', reference: 'new', occurredAt: new Date('2026-02-01T00:00:00Z'), expiresAt: new Date('2099-02-01T00:00:00Z') },
      ],
    ]);
    // The SUM says 150; 100 of it has lapsed.
    expect(await wallet.balance(asDb(db), env, 7)).toBe(50);
  });

  it('spends the oldest-expiring grant first when reading the balance', async () => {
    const db = fakeDb([
      aggregate('120', '2'),
      [
        { id: 1, amount: '100', reference: 'late', occurredAt: new Date('2026-01-01T00:00:00Z'), expiresAt: new Date('2099-01-01T00:00:00Z') },
        { id: 2, amount: '50', reference: 'soon', occurredAt: new Date('2026-01-02T00:00:00Z'), expiresAt: new Date('2098-01-01T00:00:00Z') },
        { id: 3, amount: '-30', reference: 'use', occurredAt: new Date('2026-01-03T00:00:00Z'), expiresAt: null },
      ],
    ]);
    expect(await wallet.balance(asDb(db), env, 7)).toBe(120);
    const refund = fakeDb([
      [
        { id: 1, amount: '100', reference: 'late', occurredAt: new Date('2026-01-01T00:00:00Z'), expiresAt: new Date('2099-01-01T00:00:00Z') },
        { id: 2, amount: '50', reference: 'soon', occurredAt: new Date('2026-01-02T00:00:00Z'), expiresAt: new Date('2098-01-01T00:00:00Z') },
        { id: 3, amount: '-30', reference: 'use', occurredAt: new Date('2026-01-03T00:00:00Z'), expiresAt: null },
      ],
    ]);
    // `soon` expires first, so the 30 spent came out of it.
    expect(await wallet.remainingOfGrant(asDb(refund), 7, 'soon')).toBe(20);
  });

  it('subtracts live holds from the balance', async () => {
    const db = fakeDb([aggregate('100', '0', '-30')]);
    expect(await wallet.balance(asDb(db), env, 7)).toBe(70);
  });
});

describe('prepaidBalance — holds', () => {
  it('refuses a hold above the balance and writes nothing', async () => {
    const db = fakeDb([[], aggregate('40')]); // no existing hold, then the balance
    const result = await wallet.hold(asDb(db), env, 7, 100, 600);
    expect(result).toEqual({ ok: false, reason: 'insufficient_credit', balance: 40, required: 100 });
    expect(db.calls.filter((c) => c.kind === 'insert')).toHaveLength(0);
  });

  it('places a hold as a negative wallet_hold row that lapses after the TTL', async () => {
    const db = fakeDb([[], aggregate('500'), [{ id: 11 }]]);
    const before = Date.now();
    const result = await wallet.hold(asDb(db), env, 7, 120, 600, 'h-1');
    expect(result).toMatchObject({ ok: true, holdId: 'h-1', held: 120, balance: 380 });
    const row = db.calls.find((c) => c.kind === 'insert')!.payload as { entryKind: string; amount: string; reference: string; expiresAt: Date };
    expect(row).toMatchObject({ entryKind: 'wallet_hold', amount: '-120', reference: 'wallet-hold:h-1' });
    expect(row.expiresAt.getTime() - before).toBeGreaterThanOrEqual(600_000 - 5);
    expect(row.expiresAt.getTime() - before).toBeLessThan(600_000 + 5_000);
    expect(invalidateCached).toHaveBeenCalledWith(env, 'test-comms:balance:t:7');
  });

  it('a repeated hold id is the same hold, not a second reservation', async () => {
    const expiresAt = new Date(Date.now() + 300_000);
    const db = fakeDb([[{ amount: '-120', expiresAt }], aggregate('380')]);
    const result = await wallet.hold(asDb(db), env, 7, 120, 600, 'h-1');
    expect(result).toMatchObject({ ok: true, holdId: 'h-1', held: 120 });
    expect(db.calls.filter((c) => c.kind === 'insert')).toHaveLength(0);
  });

  it('settle debits each line keyed `<key>:<i>`, then releases the hold', async () => {
    const expiresAt = new Date(Date.now() + 300_000);
    const db = fakeDb([[{ amount: '-120', expiresAt }], [{ id: 1 }], [{ id: 2 }], [{ id: 3 }]]);
    const result = await wallet.settle(asDb(db), env, 7, 'h-1', [
      { amount: 30, memo: 'tokens', reason: 'tokens' },
      { amount: 1, memo: 'fee', reason: 'request_fee' },
    ], 'usage:55');
    expect(result).toEqual({ ok: true, debited: 31, released: 89, replayed: false });
    const inserts = db.calls.filter((c) => c.kind === 'insert').map((c) => c.payload as Record<string, unknown>);
    expect(inserts.map((r) => r.reference)).toEqual(['usage:55:0', 'usage:55:1', 'wallet-hold-release:h-1']);
    expect(inserts[0]).toMatchObject({ entryKind: 'spend', amount: '-30', metadata: { reason: 'tokens', holdId: 'h-1' } });
    // The release copies the hold's lapse instant, so a live pair nets to zero and a lapsed pair is ignored.
    expect(inserts[2]).toMatchObject({ entryKind: 'wallet_hold_release', amount: '120', expiresAt });
  });

  it('settle is idempotent on its key: a replay debits nothing new', async () => {
    const expiresAt = new Date(Date.now() + 300_000);
    // Every insert conflicts: the lines and the release were already written.
    const db = fakeDb([[{ amount: '-120', expiresAt }], [], [], []]);
    const result = await wallet.settle(asDb(db), env, 7, 'h-1', [
      { amount: 30, memo: 'tokens' },
      { amount: 1, memo: 'fee' },
    ], 'usage:55');
    expect(result).toEqual({ ok: true, debited: 31, released: 89, replayed: true });
    expect(invalidateCached).not.toHaveBeenCalled();
  });

  it('settle on an unknown hold changes nothing', async () => {
    const db = fakeDb([[]]);
    expect(await wallet.settle(asDb(db), env, 7, 'ghost', [{ amount: 5, memo: 'x' }], 'k')).toEqual({ ok: false, reason: 'hold_not_found' });
    expect(db.calls.filter((c) => c.kind === 'insert')).toHaveLength(0);
  });

  it('a line past the hold still debits (the vendor bill is what it is)', async () => {
    const db = fakeDb([[{ amount: '-10', expiresAt: new Date(Date.now() + 1000) }], [{ id: 1 }], [{ id: 2 }]]);
    expect(await wallet.settle(asDb(db), env, 7, 'h-1', [{ amount: 25, memo: 'x' }], 'k')).toMatchObject({ debited: 25, released: 0 });
  });

  it('release writes the cancelling row once; unknown or repeated releases are false', async () => {
    const expiresAt = new Date(Date.now() + 300_000);
    const first = fakeDb([[{ amount: '-120', expiresAt }], [{ id: 5 }]]);
    expect(await wallet.release(asDb(first), env, 7, 'h-1')).toBe(true);
    expect(first.calls.find((c) => c.kind === 'insert')!.payload).toMatchObject({ entryKind: 'wallet_hold_release', amount: '120', reference: 'wallet-hold-release:h-1' });

    const again = fakeDb([[{ amount: '-120', expiresAt }], []]);
    expect(await wallet.release(asDb(again), env, 7, 'h-1')).toBe(false);

    const ghost = fakeDb([[]]);
    expect(await wallet.release(asDb(ghost), env, 7, 'ghost')).toBe(false);
  });

  it('an expired hold is released on the next read: only holds still in the future are counted', async () => {
    // `holds` is aggregated IN the query with `expires_at > <now>`; a hold whose TTL has passed is
    // outside that window, so a read after the TTL returns the full balance with no cron.
    const read = async (rows: unknown[]) => {
      const db = fakeDb([rows]);
      await wallet.balance(asDb(db), env, 7);
      return db;
    };
    const before = Date.now();
    const db = await read(aggregate('100', '0', '0'));
    const shape = db.calls[0]!.args[0] as { holds: unknown };
    const text = dump(shape.holds);
    expect(text).toContain('wallet_hold');
    const stamp = /(\d{4}-\d{2}-\d{2}T[\d:.]+Z)/.exec(text)?.[1];
    expect(stamp).toBeDefined();
    expect(new Date(stamp!).getTime()).toBeGreaterThanOrEqual(before - 5);
    // The result of that read: nothing is held, so the full 100 is spendable.
    expect(await wallet.balance(asDb(fakeDb([aggregate('100', '0', '0')])), env, 7)).toBe(100);
  });
});
