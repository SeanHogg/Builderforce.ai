/**
 * Session-replay recording wallet — credits and the free monthly allowance
 * as two accounts on the same `ledger_entries` denomination.
 *
 * Paid packs credit `account_ref = tenantId` through {@link replayWallet}, the shared
 * prepaid-balance primitive: a pack carries `expires_at` twelve months out, spends eat
 * the oldest-expiring grant first and an expired remainder stops counting (the expiry
 * machine lives in `kernel/ledgerExpiry.ts`, not here). The free allowance never
 * writes a grant: spend against `account_ref = free:yyyy-mm` is what the month has
 * used, and remaining is `freeMonthlyUnits - used`. That keeps the free pool from
 * mixing with paid credits (a balance of the tenant account would otherwise look like
 * leftover free recordings a refund could claw back).
 */

import { eq } from 'drizzle-orm';
import type { Db } from '../../infrastructure/database/connection';
import type { Env } from '../../env';
import { ledgerEntries } from '../../infrastructure/database/schema';
import { scopedToTenant } from '../../infrastructure/database/tenantScope';
import { accountLedger } from '../kernel/accountLedger';
import { prepaidBalance } from '../kernel/prepaidBalance';
import {
  REPLAY_FREE_MONTHLY_UNITS,
  REPLAY_RECORDINGS_DENOMINATION,
  replayPeriod,
} from './replayCatalog';

export interface ReplayWalletSnapshot {
  credits: number;
  freeUsed: number;
  freeRemaining: number;
  period: string;
}

/** The paid wallet: packs credit it (`prepaidPacks`), recordings debit it. */
export const replayWallet = prepaidBalance(REPLAY_RECORDINGS_DENOMINATION, 'replay');

/** The free month's account: only spends, so `used` is the negated balance. */
const freeLedger = accountLedger(
  REPLAY_RECORDINGS_DENOMINATION,
  'replay-free',
  (tenantId, account) => `replay:free:t:${tenantId}:${account.ref.slice('free:'.length)}`,
);
const freeAccount = (period: string) => ({ kind: 'tenant', ref: `free:${period}` }) as const;

/**
 * An operator's audited credit grant (D17: the Builderforce workspace is customer
 * #1 and holds credits the same way a buyer does — no unmetered back door). The
 * reference is `replay-grant:<admin audit id>`, so one audit row can never credit
 * twice. Grants do not expire: an operator decision is not a purchase on a clock.
 */
export async function creditReplayGrant(
  db: Db,
  env: Env | undefined,
  input: { tenantId: number; units: number; auditId: string; reason: string; actorId: string },
): Promise<boolean> {
  return replayWallet.credit(db, env as Env, {
    tenantId: input.tenantId,
    amount: input.units,
    reference: replayGrantReference(input.auditId),
    memo: `Session replay recordings — operator grant (${input.units.toLocaleString('en-US')})`,
    metadata: { kind: 'operator_grant', auditId: input.auditId, reason: input.reason, actorId: input.actorId },
  });
}

export function replayGrantReference(auditId: string): string {
  return `replay-grant:${auditId}`;
}

export async function debitReplayCredits(
  db: Db,
  env: Env | undefined,
  input: {
    tenantId: number;
    units: number;
    reference: string;
    memo: string;
    metadata?: Record<string, unknown>;
  },
): Promise<boolean> {
  return replayWallet.debit(db, env as Env, { ...input, amount: input.units });
}

export async function debitReplayFree(
  db: Db,
  env: Env | undefined,
  input: {
    tenantId: number;
    units: number;
    reference: string;
    period: string;
    memo: string;
    metadata?: Record<string, unknown>;
  },
): Promise<boolean> {
  return freeLedger.debit(db, env as Env, freeAccount(input.period), {
    tenantId: input.tenantId,
    amount: input.units,
    reference: input.reference,
    memo: input.memo,
    metadata: input.metadata,
  });
}

/** One movement on the paid account, as `replayUsage` reads it (has a paid spend ever happened?). */
export interface ReplayLedgerRow {
  amount: number;
  kind: string;
  reference: string | null;
  occurredAt: Date;
}

export async function loadGrantRows(db: Db, tenantId: number): Promise<ReplayLedgerRow[]> {
  const rows = await db
    .select({
      amount: ledgerEntries.amount,
      kind: ledgerEntries.entryKind,
      reference: ledgerEntries.reference,
      occurredAt: ledgerEntries.occurredAt,
    })
    .from(ledgerEntries)
    .where(scopedToTenant(
      ledgerEntries,
      tenantId,
      eq(ledgerEntries.accountKind, 'tenant'),
      eq(ledgerEntries.accountRef, String(tenantId)),
      eq(ledgerEntries.denomination, REPLAY_RECORDINGS_DENOMINATION),
    ));
  return rows.map((row) => ({
    amount: Math.round(Number(row.amount)),
    kind: row.kind,
    reference: row.reference,
    occurredAt: row.occurredAt instanceof Date ? row.occurredAt : new Date(String(row.occurredAt)),
  }));
}

/** Claw back `units` of a refunded pack — a `refund` entry, so it reads as one on the statement. */
export async function refundReplayCredits(
  db: Db,
  env: Env | undefined,
  input: {
    tenantId: number;
    units: number;
    reference: string;
    memo: string;
    metadata?: Record<string, unknown>;
  },
): Promise<boolean> {
  return replayWallet.debit(db, env as Env, { ...input, amount: input.units, entryKind: 'refund' });
}

/** Remaining paid credits after FIFO consumption and expiry. */
export async function replayCreditBalance(
  db: Db,
  env: Env | undefined,
  tenantId: number,
): Promise<number> {
  return Math.max(0, await replayWallet.balance(db, env, tenantId));
}

export async function replayFreeUsed(
  db: Db,
  env: Env | undefined,
  tenantId: number,
  period: string,
): Promise<number> {
  // Free rows are spends (negative); used is the absolute value.
  return Math.max(0, -(await freeLedger.balance(db, env, tenantId, freeAccount(period))));
}

export async function replayWalletSnapshot(
  db: Db,
  env: Env | undefined,
  tenantId: number,
  opts: { now?: Date; freeMonthlyUnits?: number } = {},
): Promise<ReplayWalletSnapshot> {
  const now = opts.now ?? new Date();
  const period = replayPeriod(now);
  const freeMonthly = opts.freeMonthlyUnits ?? REPLAY_FREE_MONTHLY_UNITS;
  const [credits, freeUsed] = await Promise.all([
    replayCreditBalance(db, env, tenantId),
    replayFreeUsed(db, env, tenantId, period),
  ]);
  return {
    credits,
    freeUsed,
    freeRemaining: Math.max(0, freeMonthly - freeUsed),
    period,
  };
}
