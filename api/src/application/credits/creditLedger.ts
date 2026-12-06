/**
 * THE AI-CREDIT LEDGER — the wallet every paid model call, BYO service fee and container
 * overage is debited from, and the one place a usage row becomes a debit.
 *
 * A credit is a whole number in the `ai_credits` denomination of `prepaidBalance`: the plan's
 * monthly allowance and bought packs are `grant` rows (the allowance expires at period end,
 * a pack after twelve months), and every debit is a `spend` keyed on the usage row that
 * caused it. What a call costs is `chargeFor` (`pricing/chargeFor.ts`); this module only
 * moves the lines it returns.
 *
 *  - {@link placeCreditHold}  before a paid call: set the call's maximum aside (10 minutes;
 *    a crashed worker's hold lapses on its own and is released lazily on the next read).
 *  - {@link debitForUsage}    after it: settle the real lines keyed on the usage row id, so a
 *    retried write debits once, and release the rest of the hold.
 *  - {@link releaseCreditHold} a failed call charges nothing.
 *
 * The usage row lives in the operational database and the ledger in the primary one, so the
 * two cannot commit in ONE transaction in production; the idempotency key is what makes the
 * pair safe instead — the debit is written straight after the row, a replay is a no-op, and
 * a row with no debit is exactly what the billing reconciliation lists.
 */
import type { PlanTier } from '@builderforce/spend-contract';
import type { Db } from '../../infrastructure/database/connection';
import type { Env } from '../../env';
import { AI_CREDITS } from '../kernel/denominations';
import { prepaidBalance } from '../kernel/prepaidBalance';
import { chargeFor, creditsOf, type ChargeLine } from '../pricing/chargeFor';

export const aiCreditsWallet = prepaidBalance(AI_CREDITS, 'ai-credits');

/** How long a hold lasts before it lapses by itself. */
export const CREDIT_HOLD_TTL_SECONDS = 600;

/** Months a bought pack lasts. */
export const CREDIT_PACK_EXPIRY_MONTHS = 12;

/** The usage-row idempotency key of a debit: `usage:<row id>`. Line `i` is `<key>:<i>`. */
export const usageDebitKey = (usageRowId: string | number): string => `usage:${usageRowId}`;

/**
 * Credits a legacy redeemed-points grant is worth. Points once bought raw model tokens at
 * the old flat wallet rate (one token per 1/1000 of a credit); the redemption keeps its
 * catalog size and is converted here, once, into the credit unit.
 */
export const REDEEMED_TOKENS_PER_CREDIT = 1_000;
export const redeemedTokensToCredits = (tokens: number): number => Math.ceil(Math.max(0, tokens) / REDEEMED_TOKENS_PER_CREDIT);

export const creditBalance = (db: Db, env: Env | undefined, tenantId: number): Promise<number> =>
  aiCreditsWallet.balance(db, env, tenantId);

export interface CreditGrant {
  tenantId: number;
  credits: number;
  /** Idempotency key: the payment, the invoice period or the redemption. */
  reference: string;
  memo: string;
  expiresAt?: Date | null;
  metadata?: Record<string, unknown>;
}

/** Add credits. False when `reference` was already granted. */
export const grantCredits = (db: Db, env: Env, grant: CreditGrant): Promise<boolean> =>
  aiCreditsWallet.credit(db, env, {
    tenantId: grant.tenantId,
    amount: grant.credits,
    reference: grant.reference,
    memo: grant.memo,
    ...(grant.expiresAt !== undefined ? { expiresAt: grant.expiresAt } : {}),
    ...(grant.metadata ? { metadata: grant.metadata } : {}),
  });

export type CreditHoldResult =
  | { ok: true; holdId: string; held: number }
  | { ok: false; balance: number; required: number };

/** Set `credits` aside for a call. Refused (never throws) when the balance cannot cover it. */
export async function placeCreditHold(
  db: Db, env: Env, input: { tenantId: number; credits: number; holdId?: string },
): Promise<CreditHoldResult> {
  const placed = await aiCreditsWallet.hold(db, env, input.tenantId, input.credits, CREDIT_HOLD_TTL_SECONDS, input.holdId);
  return placed.ok
    ? { ok: true, holdId: placed.holdId, held: placed.held }
    : { ok: false, balance: placed.balance, required: placed.required };
}

/** Give a hold back without charging (a failed call). */
export const releaseCreditHold = (db: Db, env: Env, tenantId: number, holdId: string): Promise<boolean> =>
  aiCreditsWallet.release(db, env, tenantId, holdId);

/** What the usage row asks the ledger to charge. */
export interface UsageDebitInput {
  usageRowId: string | number;
  tenantId: number;
  plan: PlanTier;
  /** The cost recorded on the row. */
  costUsdMillicents: number;
  byo: boolean;
  /** Own-machine surfaces (on-prem / VSIX) are outside the platform fee. */
  ownMachine?: boolean;
  /** Served by Auto (a free vendor tier). */
  freeRoute?: boolean;
  /** The hold placed before the call, when it was a paid one. */
  holdId?: string | null;
}

export interface UsageDebit {
  lines: ChargeLine[];
  /** Credits taken from the wallet for this row. */
  credits: number;
  /** Every line had already been written: a replay. */
  replayed: boolean;
}

/**
 * Settle one usage row. Idempotent on the row id: calling it twice debits once. With a
 * hold, the lines settle against it and the remainder is released; with none (an internal
 * call, or a hold that lapsed) the same lines debit directly under the same references.
 * A row that costs nothing releases its hold and writes nothing.
 */
export async function debitForUsage(db: Db, env: Env, usage: UsageDebitInput): Promise<UsageDebit> {
  const lines = chargeFor({
    kind: 'model',
    surface: 'app',
    vendorCostMillicents: usage.costUsdMillicents,
    byoFunded: usage.byo,
    freeRoute: usage.freeRoute === true,
    ownMachine: usage.ownMachine === true,
  }, { plan: usage.plan });
  const credits = creditsOf(lines);
  const key = usageDebitKey(usage.usageRowId);

  if (credits === 0) {
    if (usage.holdId) await releaseCreditHold(db, env, usage.tenantId, usage.holdId);
    return { lines, credits: 0, replayed: false };
  }

  const holdLines = lines
    .filter((line) => line.wallet === 'credits')
    .map((line) => ({ amount: line.amountMinor, memo: `AI credits: ${line.reason}`, reason: line.reason }));

  if (usage.holdId) {
    const settled = await aiCreditsWallet.settle(db, env, usage.tenantId, usage.holdId, holdLines, key);
    if (settled.ok) return { lines, credits, replayed: settled.replayed };
    // The hold lapsed before the row was written: the vendor's bill is still owed.
  }

  let wrote = false;
  for (const [index, line] of holdLines.entries()) {
    const applied = await aiCreditsWallet.debit(db, env, {
      tenantId: usage.tenantId,
      amount: line.amount,
      reference: `${key}:${index}`,
      memo: line.memo,
      metadata: { reason: line.reason, usageRowId: usage.usageRowId },
    });
    wrote = wrote || applied;
  }
  return { lines, credits, replayed: !wrote };
}
