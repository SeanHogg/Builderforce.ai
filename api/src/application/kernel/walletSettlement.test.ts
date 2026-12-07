import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Db } from '../../infrastructure/database/connection';
import type { Env } from '../../env';
import type { PrepaidBalance } from './prepaidBalance';
import { createLedgerHolds, type HoldLedger } from './ledgerHolds';
import { placeWalletHold, releaseWalletHold, settleWalletUsage, WALLET_HOLD_TTL_SECONDS } from './walletSettlement';

const wallet = {
  hold: vi.fn(), settle: vi.fn(), release: vi.fn(), debit: vi.fn(),
} as unknown as PrepaidBalance & Record<'hold' | 'settle' | 'release' | 'debit', ReturnType<typeof vi.fn>>;
const db = {} as Db;
const env = {} as Env;
const line = { amount: 3, memo: 'API: tokens', reason: 'tokens' };

beforeEach(() => {
  for (const fn of [wallet.hold, wallet.settle, wallet.release, wallet.debit]) fn.mockReset();
  wallet.debit.mockResolvedValue(true);
});

describe('placeWalletHold', () => {
  it('holds for the shared TTL and reports the id', async () => {
    wallet.hold.mockResolvedValue({ ok: true, holdId: 'h1', held: 5, expiresAt: new Date(), balance: 1 });
    await expect(placeWalletHold(wallet, db, env, { tenantId: 4, amount: 5 })).resolves.toEqual({ ok: true, holdId: 'h1', held: 5 });
    expect(wallet.hold).toHaveBeenCalledWith(db, env, 4, 5, WALLET_HOLD_TTL_SECONDS, undefined);
  });

  it('regression: a hold above the balance is refused, not thrown', async () => {
    wallet.hold.mockResolvedValue({ ok: false, reason: 'insufficient_credit', balance: 2, required: 9 });
    await expect(placeWalletHold(wallet, db, env, { tenantId: 4, amount: 9 })).resolves.toEqual({ ok: false, balance: 2, required: 9 });
  });
});

describe('settleWalletUsage', () => {
  it('settles against the hold keyed on the usage row', async () => {
    wallet.settle.mockResolvedValue({ ok: true, debited: 3, released: 2, replayed: false });
    const out = await settleWalletUsage(wallet, db, env, { tenantId: 4, key: 'api-usage:77', usageRowId: 77, holdId: 'h1', lines: [line] });
    expect(out).toEqual({ replayed: false });
    expect(wallet.settle).toHaveBeenCalledWith(db, env, 4, 'h1', [line], 'api-usage:77');
  });

  it('regression: a replayed settle debits once — the second pass reports a replay', async () => {
    wallet.settle.mockResolvedValue({ ok: true, debited: 3, released: 0, replayed: true });
    const out = await settleWalletUsage(wallet, db, env, { tenantId: 4, key: 'api-usage:77', usageRowId: 77, holdId: 'h1', lines: [line] });
    expect(out.replayed).toBe(true);
  });

  it('a hold that lapsed before the row was written is debited directly under the same references', async () => {
    wallet.settle.mockResolvedValue({ ok: false, reason: 'hold_not_found' });
    await settleWalletUsage(wallet, db, env, { tenantId: 4, key: 'api-usage:77', usageRowId: 77, holdId: 'h1', lines: [line, line] });
    expect(wallet.debit.mock.calls.map((c) => (c[2] as { reference: string }).reference)).toEqual(['api-usage:77:0', 'api-usage:77:1']);
  });

  it('a direct debit that already exists is a replay', async () => {
    wallet.debit.mockResolvedValue(false);
    const out = await settleWalletUsage(wallet, db, env, { tenantId: 4, key: 'k', usageRowId: 1, lines: [line] });
    expect(out.replayed).toBe(true);
  });

  it('regression: a failed call (no lines) releases the hold and charges nothing', async () => {
    const out = await settleWalletUsage(wallet, db, env, { tenantId: 4, key: 'k', usageRowId: 1, holdId: 'h1', lines: [] });
    expect(out).toEqual({ replayed: false });
    expect(wallet.release).toHaveBeenCalledWith(db, env, 4, 'h1');
    expect(wallet.debit).not.toHaveBeenCalled();
    expect(wallet.settle).not.toHaveBeenCalled();
  });
});

describe('releaseWalletHold', () => {
  it('releases through the wallet', async () => {
    wallet.release.mockResolvedValue(true);
    await expect(releaseWalletHold(wallet, db, env, 4, 'h1')).resolves.toBe(true);
  });
});

/** A ledger whose balance counts a hold row only while its `expiresAt` is in the future (the lazy release). */
function fakeLedger(): HoldLedger {
  const rows: Array<{ reference: string; amount: number; expiresAt: Date | null }> = [];
  return {
    async append(_db, _env, _account, row) {
      if (rows.some((r) => r.reference === row.reference)) return false;
      rows.push({ reference: row.reference, amount: row.amount, expiresAt: row.expiresAt ?? null });
      return true;
    },
    async balance(_db, _env, _tenantId, _account, now = new Date()) {
      return rows.reduce((sum, r) => sum + (r.expiresAt && r.expiresAt <= now ? 0 : r.amount), 1_000);
    },
    async spend(_db, _env, _account, row) {
      return this.append(_db, _env, _account, { ...row, amount: -row.amount, entryKind: 'spend' });
    },
  };
}

describe('an expired API hold', () => {
  it('regression: is released on the next balance read, with no reaper', async () => {
    const ledger = fakeLedger();
    const account = { kind: 'tenant', ref: '4' } as never;
    // `hold` first looks for an existing hold under the same id (the idempotent replay); there is none.
    const noStoredHold = { select: () => ({ from: () => ({ where: () => ({ limit: async () => [] }) }) }) } as unknown as Db;
    const placed = await createLedgerHolds('api_usd', ledger).hold(noStoredHold, env, account, { tenantId: 4, amount: 400, ttlSeconds: 600, holdId: 'h' });
    expect(placed.ok).toBe(true);
    expect(await ledger.balance(db, env, 4, account, new Date())).toBe(600);
    expect(await ledger.balance(db, env, 4, account, new Date(Date.now() + 601_000))).toBe(1_000);
  });
});
