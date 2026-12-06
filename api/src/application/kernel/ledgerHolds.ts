/**
 * RESERVE-THEN-SETTLE for a prepaid account — `hold` / `settle` / `release`.
 *
 * A vendor call's price is known only after it returns, but the balance has to be
 * protected BEFORE it (zero-cost-platform §8.5). So the caller places a hold for the
 * call's maximum, runs the call, then settles the real lines and the rest of the
 * hold falls away; a failed call releases it and charges nothing.
 *
 * A hold is an append-only pair of ledger rows, never an updated total:
 *   `wallet_hold`          −amount, reference `wallet-hold:<id>`, `expires_at` = lapse time
 *   `wallet_hold_release`  +amount, reference `wallet-hold-release:<id>`, same `expires_at`
 * (distinct kinds from escrow's `hold`). The balance read counts a hold row only while
 * its `expires_at` is in the future, and the release copies that instant — so a live
 * pair nets to zero and a lapsed pair is ignored. That is the lazy release: no cron, no
 * reaper; the next balance read after the TTL simply stops counting the hold.
 *
 * Idempotency: a hold id is its own key; a settle is keyed by the caller's
 * `idempotencyKey` (line `i` is `<key>:<i>`), so a retried write debits once. Settle
 * writes its spends BEFORE the release, so a crash between them leaves the hold counted
 * (never under-charged) until a retry — or its TTL — closes it.
 */

import { and, eq } from 'drizzle-orm';
import type { Db } from '../../infrastructure/database/connection';
import type { Env } from '../../env';
import { ledgerEntries } from '../../infrastructure/database/schema';
import type { LedgerAccount } from './ledgerAccount';

export const HOLD_KIND = 'wallet_hold';
export const HOLD_RELEASE_KIND = 'wallet_hold_release';
export const HOLD_KINDS = [HOLD_KIND, HOLD_RELEASE_KIND] as const;

export const holdReference = (holdId: string) => `wallet-hold:${holdId}`;
export const holdReleaseReference = (holdId: string) => `wallet-hold-release:${holdId}`;

/** What `ledgerHolds` needs from the ledger machine it is part of. */
export interface HoldLedger {
  /** Idempotent signed insert; false when `reference` already existed. Invalidates the balance cache. */
  append(db: Db, env: Env, account: LedgerAccount, row: {
    tenantId: number; amount: number; entryKind: string; reference: string; memo: string;
    metadata?: Record<string, unknown>; expiresAt?: Date | null;
  }): Promise<boolean>;
  balance(db: Db, env: Env | undefined, tenantId: number, account: LedgerAccount, now?: Date): Promise<number>;
  /** Spend `amount` (positive) under `reference`; false when already applied. */
  spend(db: Db, env: Env, account: LedgerAccount, row: {
    tenantId: number; amount: number; reference: string; memo: string; metadata?: Record<string, unknown>;
  }): Promise<boolean>;
}

export interface HoldLine {
  amount: number;
  memo: string;
  /** Why this line was charged (`tokens`, `request_fee`, …), recorded on the row. */
  reason?: string;
  metadata?: Record<string, unknown>;
}

export type HoldRefusal = { ok: false; reason: 'insufficient_credit'; balance: number; required: number };
export type HoldPlaced = { ok: true; holdId: string; held: number; expiresAt: Date; balance: number };
export type SettleRefusal = { ok: false; reason: 'hold_not_found' };
export type Settled = { ok: true; debited: number; released: number; replayed: boolean };

export interface LedgerHolds {
  hold(db: Db, env: Env, account: LedgerAccount, input: {
    tenantId: number; amount: number; ttlSeconds: number; holdId?: string; memo?: string; now?: Date;
  }): Promise<HoldPlaced | HoldRefusal>;
  settle(db: Db, env: Env, account: LedgerAccount, input: {
    tenantId: number; holdId: string; lines: readonly HoldLine[]; idempotencyKey: string;
  }): Promise<Settled | SettleRefusal>;
  /** Cancel a hold. False when it never existed or was already released. */
  release(db: Db, env: Env, account: LedgerAccount, input: { tenantId: number; holdId: string }): Promise<boolean>;
}

interface StoredHold { amount: number; expiresAt: Date | null }

async function findHold(db: Db, tenantId: number, account: LedgerAccount, denomination: string, holdId: string): Promise<StoredHold | null> {
  const [row] = await db
    .select({ amount: ledgerEntries.amount, expiresAt: ledgerEntries.expiresAt })
    .from(ledgerEntries)
    .where(and(
      eq(ledgerEntries.tenantId, tenantId),
      eq(ledgerEntries.accountKind, account.kind),
      eq(ledgerEntries.accountRef, account.ref),
      eq(ledgerEntries.denomination, denomination),
      eq(ledgerEntries.reference, holdReference(holdId)),
      eq(ledgerEntries.entryKind, HOLD_KIND),
    ))
    .limit(1);
  if (!row) return null;
  const expires = row.expiresAt == null ? null : (row.expiresAt instanceof Date ? row.expiresAt : new Date(row.expiresAt));
  return { amount: Math.abs(Math.round(Number(row.amount))), expiresAt: expires };
}

export function createLedgerHolds(denomination: string, ledger: HoldLedger): LedgerHolds {
  async function closeHold(db: Db, env: Env, account: LedgerAccount, tenantId: number, holdId: string, stored: StoredHold): Promise<boolean> {
    return ledger.append(db, env, account, {
      tenantId,
      amount: stored.amount,
      entryKind: HOLD_RELEASE_KIND,
      reference: holdReleaseReference(holdId),
      memo: `Release hold ${holdId}`,
      metadata: { holdId },
      expiresAt: stored.expiresAt,
    });
  }

  return {
    async hold(db, env, account, input) {
      const required = Math.ceil(input.amount);
      const now = input.now ?? new Date();
      const holdId = input.holdId ?? crypto.randomUUID();
      const existing = await findHold(db, input.tenantId, account, denomination, holdId);
      if (existing) {
        // Same hold id again: the same hold, not a second reservation.
        return {
          ok: true, holdId, held: existing.amount,
          expiresAt: existing.expiresAt ?? new Date(now.getTime() + input.ttlSeconds * 1000),
          balance: await ledger.balance(db, env, input.tenantId, account, now),
        };
      }
      const balance = await ledger.balance(db, env, input.tenantId, account, now);
      if (required <= 0 || balance < required) return { ok: false, reason: 'insufficient_credit', balance, required };

      const expiresAt = new Date(now.getTime() + input.ttlSeconds * 1000);
      await ledger.append(db, env, account, {
        tenantId: input.tenantId,
        amount: -required,
        entryKind: HOLD_KIND,
        reference: holdReference(holdId),
        memo: input.memo ?? `Hold ${holdId}`,
        metadata: { holdId },
        expiresAt,
      });
      return { ok: true, holdId, held: required, expiresAt, balance: balance - required };
    },

    async settle(db, env, account, input) {
      const stored = await findHold(db, input.tenantId, account, denomination, input.holdId);
      if (!stored) return { ok: false, reason: 'hold_not_found' };

      let debited = 0;
      let applied = 0;
      for (const [index, line] of input.lines.entries()) {
        const amount = Math.ceil(line.amount);
        if (amount <= 0) continue;
        const wrote = await ledger.spend(db, env, account, {
          tenantId: input.tenantId,
          amount,
          reference: `${input.idempotencyKey}:${index}`,
          memo: line.memo,
          metadata: { ...line.metadata, ...(line.reason ? { reason: line.reason } : {}), holdId: input.holdId },
        });
        debited += amount;
        if (wrote) applied += 1;
      }
      // Spends first, release after: a crash in between never under-charges.
      await closeHold(db, env, account, input.tenantId, input.holdId, stored);
      return { ok: true, debited, released: Math.max(0, stored.amount - debited), replayed: input.lines.length > 0 && applied === 0 };
    },

    async release(db, env, account, input) {
      const stored = await findHold(db, input.tenantId, account, denomination, input.holdId);
      if (!stored) return false;
      return closeHold(db, env, account, input.tenantId, input.holdId, stored);
    },
  };
}
