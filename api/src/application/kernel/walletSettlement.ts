/**
 * THE WALLET SETTLEMENT SEQUENCE — hold, release, and settle-a-usage-row on any
 * {@link PrepaidBalance}, written once.
 *
 * The AI-credit wallet (`credits/creditLedger.ts`) and the prepaid API wallet
 * (`apiWallet/apiLedger.ts`) charge a usage row the same way: set the call's maximum aside for a
 * TTL, run the call, then settle the real lines keyed on the usage row id and release the rest —
 * or, when the hold lapsed before the row was written, debit the same lines directly under the
 * same references because the vendor's bill is still owed. A failed call releases the hold and
 * charges nothing. Only the denomination, the memo wording and the charge rule differ, so those
 * are parameters and this sequence is not copied.
 *
 * Idempotency is the reference: line `i` of a row is `<key>:<i>`, so a retried write debits once.
 * The usage row (operational database) and the ledger (primary database) cannot share ONE
 * transaction in production; the idempotent settle-by-row-id is what makes the pair safe — the
 * debit is written straight after the row, a replay is a no-op, and a row with no debit is what the
 * billing reconciliation lists.
 */
import type { Db } from '../../infrastructure/database/connection';
import type { Env } from '../../env';
import type { PrepaidBalance, PrepaidHoldLine } from './prepaidBalance';

/** How long a hold lasts before it lapses by itself (released lazily on the next balance read). */
export const WALLET_HOLD_TTL_SECONDS = 600;

export type WalletHoldResult =
  | { ok: true; holdId: string; held: number }
  | { ok: false; balance: number; required: number };

/** Set `amount` aside for a call. Refused (never throws on a short balance) when it cannot be covered. */
export async function placeWalletHold(
  wallet: PrepaidBalance,
  db: Db,
  env: Env,
  input: { tenantId: number; amount: number; holdId?: string },
): Promise<WalletHoldResult> {
  const placed = await wallet.hold(db, env, input.tenantId, input.amount, WALLET_HOLD_TTL_SECONDS, input.holdId);
  return placed.ok
    ? { ok: true, holdId: placed.holdId, held: placed.held }
    : { ok: false, balance: placed.balance, required: placed.required };
}

/** Give a hold back without charging (a failed call). */
export const releaseWalletHold = (wallet: PrepaidBalance, db: Db, env: Env, tenantId: number, holdId: string): Promise<boolean> =>
  wallet.release(db, env, tenantId, holdId);

export interface WalletUsageSettlement {
  tenantId: number;
  /** The usage row (or other event) the debit is keyed on: line `i` is `<key>:<i>`. */
  key: string;
  usageRowId: string | number;
  /** The hold placed before the call, when one was. */
  holdId?: string | null;
  lines: readonly PrepaidHoldLine[];
}

/**
 * Settle the lines of one usage row. With a live hold they settle against it and the remainder is
 * released; with none (or a lapsed one) they debit directly under the same references. No lines:
 * the hold is released and nothing is written. Returns whether this was a replay (every line was
 * already written).
 */
export async function settleWalletUsage(
  wallet: PrepaidBalance,
  db: Db,
  env: Env,
  input: WalletUsageSettlement,
): Promise<{ replayed: boolean }> {
  if (input.lines.length === 0) {
    if (input.holdId) await releaseWalletHold(wallet, db, env, input.tenantId, input.holdId);
    return { replayed: false };
  }

  if (input.holdId) {
    const settled = await wallet.settle(db, env, input.tenantId, input.holdId, input.lines, input.key);
    if (settled.ok) return { replayed: settled.replayed };
    // The hold lapsed before the row was written: the vendor's bill is still owed.
  }

  let wrote = false;
  for (const [index, line] of input.lines.entries()) {
    const applied = await wallet.debit(db, env, {
      tenantId: input.tenantId,
      amount: line.amount,
      reference: `${input.key}:${index}`,
      memo: line.memo,
      metadata: { ...line.metadata, reason: line.reason, usageRowId: input.usageRowId },
    });
    wrote = wrote || applied;
  }
  return { replayed: !wrote };
}
