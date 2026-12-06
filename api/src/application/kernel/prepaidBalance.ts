/**
 * A PREPAID BALANCE — one tenant's spendable account in one ledger denomination.
 *
 * Communication credit, Spawn's build tokens and session-replay recordings are the
 * same machine with a different unit: money comes in as a `grant` keyed on the
 * payment, usage goes out as a `spend` keyed on the thing that used it, and a spend
 * is refused BEFORE the vendor call when the balance cannot cover it. Each used to be
 * (or would have been) its own copy of that sequence, and a copy is where one of them
 * forgets the cache invalidation or the idempotent insert.
 *
 * The balance is derived from `ledger_entries`, cached and invalidated on write, so
 * there is one answer and it is derived from the movements that justify it — never a
 * stored total beside them. A grant may EXPIRE (`expiresAt`): spends consume the
 * oldest-expiring grant first and a lapsed remainder stops counting (`ledgerExpiry.ts`).
 *
 * Two ways to protect a spend:
 *  - {@link PrepaidBalance.reserve} — the cheap check: can the tenant afford it now?
 *    Holds nothing; two concurrent spends can overdraw by one event.
 *  - {@link PrepaidBalance.hold} / `settle` / `release` — reserve-then-settle: the
 *    amount is set aside for a TTL, the real lines are settled idempotently, the rest
 *    is released. A hold nobody settles lapses by itself and is released lazily on the
 *    next balance read (`ledgerHolds.ts`) — there is no reaper.
 *
 * Units are whole numbers of the denomination's own unit (cents for comms, model
 * tokens for Spawn). Debits round UP: a fractional vendor price rounded down bills
 * every event at less than it cost, a loss that scales exactly with usage.
 */

import type { Db } from '../../infrastructure/database/connection';
import type { Env } from '../../env';
import type { Denomination } from './denominations';
import { accountLedger } from './accountLedger';
import type { HoldLine, HoldPlaced, HoldRefusal, Settled, SettleRefusal } from './ledgerHolds';
import type { LedgerAccount } from './ledgerAccount';

export interface PrepaidMovement {
  tenantId: number;
  amount: number;
  /** Idempotency key: the payment for a grant, the usage event for a spend. */
  reference: string;
  memo: string;
  metadata?: Record<string, unknown>;
  /** A grant's expiry; the unspent remainder stops counting after it. */
  expiresAt?: Date | null;
  /** A clawback is a `refund`, not a `spend`. */
  entryKind?: 'grant' | 'spend' | 'refund';
}

export type PrepaidRefusal = { ok: false; reason: 'insufficient_credit'; balance: number; required: number };
export type PrepaidReservation = { ok: true; balance: number };
export type PrepaidHoldLine = HoldLine;
export type PrepaidHold = HoldPlaced;
export type PrepaidHoldRefusal = HoldRefusal;
export type PrepaidSettlement = Settled;
export type PrepaidSettleRefusal = SettleRefusal;

export interface PrepaidStatementRow {
  id: number;
  amount: number;
  kind: string;
  memo: string | null;
  occurredAt: string;
}

export interface PrepaidBalance {
  /** Unspent, unexpired balance, net of live holds. */
  balance(db: Db, env: Env | undefined, tenantId: number): Promise<number>;
  /** Add to the balance. False when `reference` was already applied. */
  credit(db: Db, env: Env, input: PrepaidMovement): Promise<boolean>;
  /** Take from the balance. False when `reference` was already applied. */
  debit(db: Db, env: Env, input: PrepaidMovement): Promise<boolean>;
  /**
   * Can the tenant afford `amount` now? Called BEFORE the vendor call. Holds
   * nothing: the race it leaves open — two concurrent spends both passing at a
   * balance that covers one — overdraws by at most one event. Use {@link hold} when
   * that is not acceptable.
   */
  reserve(db: Db, env: Env | undefined, tenantId: number, amount: number): Promise<PrepaidReservation | PrepaidRefusal>;
  /**
   * Set `amount` aside for `ttlSeconds`. Refused when the balance cannot cover it.
   * `holdId` makes the call idempotent (the same id is the same hold).
   */
  hold(db: Db, env: Env, tenantId: number, amount: number, ttlSeconds: number, holdId?: string): Promise<PrepaidHold | PrepaidHoldRefusal>;
  /**
   * Debit the real `lines` against a hold and release the rest of it. Idempotent on
   * `idempotencyKey`: a retried settlement debits once. A line past the hold still
   * debits (the vendor's bill is what it is).
   */
  settle(db: Db, env: Env, tenantId: number, holdId: string, lines: readonly PrepaidHoldLine[], idempotencyKey: string): Promise<PrepaidSettlement | PrepaidSettleRefusal>;
  /** Give a hold back without charging. False when it never existed or was already released. */
  release(db: Db, env: Env, tenantId: number, holdId: string): Promise<boolean>;
  /** What is left of ONE grant (by its reference) after FIFO consumption; 0 once expired. */
  remainingOfGrant(db: Db, tenantId: number, grantReference: string, now?: Date): Promise<number>;
  /** The statement — what the balance was spent on, newest first. */
  statement(db: Db, tenantId: number, limit?: number): Promise<PrepaidStatementRow[]>;
}

/** The balance of `denomination`, cached under `cachePrefix`. The account is the
 *  tenant's own — {@link accountLedger} is the machine, this fixes whose account. */
export function prepaidBalance(denomination: Denomination, cachePrefix: string): PrepaidBalance {
  const tenantAccount = (tenantId: number): LedgerAccount => ({ kind: 'tenant', ref: String(tenantId) });
  // The cache key predates accountLedger; keep it byte-stable.
  const ledger = accountLedger(denomination, cachePrefix, (tenantId) => `${cachePrefix}:balance:t:${tenantId}`);
  const balance: PrepaidBalance['balance'] = (db, env, tenantId) => ledger.balance(db, env, tenantId, tenantAccount(tenantId));

  return {
    balance,
    credit: (db, env, input) => ledger.credit(db, env, tenantAccount(input.tenantId), input),
    debit: (db, env, input) => ledger.debit(db, env, tenantAccount(input.tenantId), input),
    async reserve(db, env, tenantId, amount) {
      const current = await balance(db, env, tenantId);
      const required = Math.ceil(amount);
      if (current < required) return { ok: false, reason: 'insufficient_credit', balance: current, required };
      return { ok: true, balance: current };
    },
    hold: (db, env, tenantId, amount, ttlSeconds, holdId) =>
      ledger.hold(db, env, tenantAccount(tenantId), { tenantId, amount, ttlSeconds, holdId }),
    settle: (db, env, tenantId, holdId, lines, idempotencyKey) =>
      ledger.settle(db, env, tenantAccount(tenantId), { tenantId, holdId, lines, idempotencyKey }),
    release: (db, env, tenantId, holdId) => ledger.release(db, env, tenantAccount(tenantId), { tenantId, holdId }),
    remainingOfGrant: (db, tenantId, grantReference, now) =>
      ledger.remainingOfGrant(db, tenantId, tenantAccount(tenantId), grantReference, now),
    statement: (db, tenantId, limit) => ledger.statement(db, tenantId, tenantAccount(tenantId), limit),
  };
}
