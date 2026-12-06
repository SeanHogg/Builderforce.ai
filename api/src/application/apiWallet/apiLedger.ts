/**
 * THE API WALLET — the prepaid `api_usd` balance a `bfk_*` API-key call is debited from.
 *
 * Whole US CENTS in the `api_usd` denomination of `prepaidBalance`: a top-up is a `grant` keyed on
 * its payment (12-month expiry, `P7-B`), every call is a `spend` keyed on the usage row that caused
 * it. What a call costs is `chargeFor` on the `api` surface; the hold, release and settle sequence
 * is the one the AI-credit wallet uses (`kernel/walletSettlement.ts`) — only the denomination and
 * the memo differ. In-app calls never touch this wallet; they stay on credits.
 *
 *  - {@link placeApiHold}   before the vendor call: set the call's maximum aside (ten minutes; a
 *                           crashed worker's hold lapses and is released lazily on the next read).
 *  - {@link settleApiUsage} after it: settle the real lines keyed on the usage row id, so a retried
 *                           write debits once, and release the rest of the hold.
 *  - {@link releaseApiHold} a failed call charges nothing.
 */
import type { Db } from '../../infrastructure/database/connection';
import type { Env } from '../../env';
import { API_USD } from '../kernel/denominations';
import { prepaidBalance } from '../kernel/prepaidBalance';
import {
  placeWalletHold, releaseWalletHold, settleWalletUsage, type WalletHoldResult,
} from '../kernel/walletSettlement';
import type { ChargeLine } from '../pricing/chargeFor';

export const apiUsdWallet = prepaidBalance(API_USD, 'api-usd');

/** The usage-row idempotency key of an API debit: `api-usage:<row id>`. Line `i` is `<key>:<i>`. */
export const apiUsageDebitKey = (usageRowId: string | number): string => `api-usage:${usageRowId}`;

/** Unspent, unexpired cents net of live holds (an expired hold stops counting on this read). */
export const apiBalance = (db: Db, env: Env | undefined, tenantId: number): Promise<number> =>
  apiUsdWallet.balance(db, env, tenantId);

/** Set `cents` aside for a call. Refused (never throws on a short balance) when it cannot be covered. */
export const placeApiHold = (
  db: Db, env: Env, input: { tenantId: number; cents: number; holdId?: string },
): Promise<WalletHoldResult> =>
  placeWalletHold(apiUsdWallet, db, env, {
    tenantId: input.tenantId,
    amount: input.cents,
    ...(input.holdId !== undefined ? { holdId: input.holdId } : {}),
  });

/** Give a hold back without charging (a failed call). */
export const releaseApiHold = (db: Db, env: Env, tenantId: number, holdId: string): Promise<boolean> =>
  releaseWalletHold(apiUsdWallet, db, env, tenantId, holdId);

/** Settle the `api_usd` lines of one usage row against its hold (or directly when it lapsed). */
export function settleApiUsage(
  db: Db,
  env: Env,
  input: {
    tenantId: number; usageRowId: string | number; holdId: string | null; lines: readonly ChargeLine[];
    /** Recorded on every line (the router's baseline and savings), so the usage page can show them. */
    metadata?: Record<string, unknown>;
  },
): Promise<{ replayed: boolean }> {
  return settleWalletUsage(apiUsdWallet, db, env, {
    tenantId: input.tenantId,
    key: apiUsageDebitKey(input.usageRowId),
    usageRowId: input.usageRowId,
    holdId: input.holdId,
    lines: input.lines
      .filter((line) => line.wallet === 'api_usd')
      .map((line) => ({
        amount: line.amountMinor, memo: `API: ${line.reason}`, reason: line.reason,
        ...(input.metadata ? { metadata: input.metadata } : {}),
      })),
  });
}
