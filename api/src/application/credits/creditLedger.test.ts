import { describe, expect, it, vi, beforeEach } from 'vitest';
import type { Db } from '../../infrastructure/database/connection';
import type { Env } from '../../env';

const wallet = vi.hoisted(() => ({
  balance: vi.fn(), credit: vi.fn(), debit: vi.fn(), hold: vi.fn(), settle: vi.fn(), release: vi.fn(),
}));
vi.mock('../kernel/prepaidBalance', () => ({ prepaidBalance: () => wallet }));

import { debitForUsage, grantCredits, placeCreditHold, redeemedTokensToCredits, usageDebitKey } from './creditLedger';

const db = {} as Db;
const env = {} as Env;
const usage = (over: Record<string, unknown> = {}) => ({
  usageRowId: 77, tenantId: 5, plan: 'pro' as const, costUsdMillicents: 900, byo: false, ...over,
});

beforeEach(() => {
  Object.values(wallet).forEach((fn) => fn.mockReset());
  wallet.debit.mockResolvedValue(true);
  wallet.settle.mockResolvedValue({ ok: true, debited: 3, released: 1, replayed: false });
});

describe('debitForUsage', () => {
  it('debits ceil(vendor cost) credits keyed on the usage row id', async () => {
    const result = await debitForUsage(db, env, usage());
    expect(result.credits).toBe(3);
    expect(wallet.debit).toHaveBeenCalledWith(db, env, expect.objectContaining({
      tenantId: 5, amount: 3, reference: `${usageDebitKey(77)}:0`,
    }));
  });

  it('Auto debits nothing and writes no ledger row', async () => {
    const result = await debitForUsage(db, env, usage({ freeRoute: true }));
    expect(result).toMatchObject({ credits: 0, lines: [] });
    expect(wallet.debit).not.toHaveBeenCalled();
    expect(wallet.settle).not.toHaveBeenCalled();
  });

  it('a call that costs nothing releases its hold instead of settling', async () => {
    await debitForUsage(db, env, usage({ costUsdMillicents: 0, holdId: 'h1' }));
    expect(wallet.release).toHaveBeenCalledWith(db, env, 5, 'h1');
    expect(wallet.settle).not.toHaveBeenCalled();
  });

  it('settles against the hold with the usage key, so a replay debits once', async () => {
    wallet.settle.mockResolvedValueOnce({ ok: true, debited: 3, released: 0, replayed: true });
    const result = await debitForUsage(db, env, usage({ holdId: 'h1' }));
    expect(wallet.settle).toHaveBeenCalledWith(db, env, 5, 'h1', [expect.objectContaining({ amount: 3, reason: 'tokens' })], 'usage:77');
    expect(result.replayed).toBe(true);
  });

  it('settle is idempotent on the usage row id: a second write of the same row is a no-op', async () => {
    wallet.debit.mockResolvedValueOnce(true).mockResolvedValueOnce(false);
    const first = await debitForUsage(db, env, usage());
    const second = await debitForUsage(db, env, usage());
    expect(first.replayed).toBe(false);
    expect(second.replayed).toBe(true);
    expect(wallet.debit.mock.calls[0]?.[2]).toMatchObject({ reference: 'usage:77:0' });
    expect(wallet.debit.mock.calls[1]?.[2]).toMatchObject({ reference: 'usage:77:0' });
  });

  it('a lapsed hold falls back to a direct debit under the same references', async () => {
    wallet.settle.mockResolvedValueOnce({ ok: false, reason: 'hold_not_found' });
    const result = await debitForUsage(db, env, usage({ holdId: 'gone' }));
    expect(result.credits).toBe(3);
    expect(wallet.debit).toHaveBeenCalledWith(db, env, expect.objectContaining({ reference: 'usage:77:0' }));
  });

  it('Free BYO charges one credit, paid BYO charges none', async () => {
    const free = await debitForUsage(db, env, usage({ plan: 'free', byo: true, costUsdMillicents: 0 }));
    expect(free.lines).toEqual([{ wallet: 'credits', amountMinor: 1, reason: 'byo_service_fee' }]);
    wallet.debit.mockClear();
    const paid = await debitForUsage(db, env, usage({ plan: 'pro', byo: true, costUsdMillicents: 0 }));
    expect(paid.credits).toBe(0);
    expect(wallet.debit).not.toHaveBeenCalled();
  });
});

describe('credit grants and holds', () => {
  it('grants carry their expiry and idempotency reference', async () => {
    wallet.credit.mockResolvedValue(true);
    const expiresAt = new Date('2027-01-01T00:00:00Z');
    await grantCredits(db, env, { tenantId: 5, credits: 500, reference: 'plan:inv_1', memo: 'Monthly', expiresAt });
    expect(wallet.credit).toHaveBeenCalledWith(db, env, expect.objectContaining({ amount: 500, reference: 'plan:inv_1', expiresAt }));
  });

  it('a hold the balance cannot cover is refused, not thrown', async () => {
    wallet.hold.mockResolvedValue({ ok: false, reason: 'insufficient_credit', balance: 0, required: 4 });
    expect(await placeCreditHold(db, env, { tenantId: 5, credits: 4 })).toEqual({ ok: false, balance: 0, required: 4 });
  });

  it('redeemed points convert into the credit unit, rounding up', () => {
    expect(redeemedTokensToCredits(50_000)).toBe(50);
    expect(redeemedTokensToCredits(1)).toBe(1);
    expect(redeemedTokensToCredits(0)).toBe(0);
  });
});
