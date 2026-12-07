/**
 * ONE ACCOUNT'S BALANCE in one ledger denomination — the machine under
 * {@link prepaidBalance} with the account named by the caller instead of fixed to
 * "the tenant".
 *
 * A prepaid wallet (comms credit, Spawn tokens) is one tenant's account; a board's
 * earned budget is one BOARD's account inside a tenant. The sequence is identical —
 * an idempotent insert keyed on `reference`, a cached balance, invalidate on write —
 * and the second copy is exactly where one forgets the cache invalidation, so the
 * sequence lives here once and `prepaidBalance` is this with the tenant account.
 *
 * The balance is a SUM when nothing in the account expires (one aggregate query). A
 * grant may carry `expiresAt`; then the balance is the FIFO replay in
 * `ledgerExpiry.ts` (oldest-expiring consumed first, lapsed remainder excluded). Live
 * holds (`ledgerHolds.ts`) are subtracted in both cases, and a lapsed hold simply
 * stops counting — the lazy release that needs no cron. The cache lasts 30 s and is
 * dropped on every write, so a grant lapsing is seen within that window.
 *
 * Movements are whole numbers of the denomination's unit; amounts round UP so a
 * fractional price never bills below cost.
 */

import { and, asc, desc, eq, notInArray, sql } from 'drizzle-orm';
import type { Db } from '../../infrastructure/database/connection';
import type { Env } from '../../env';
import { ledgerEntries } from '../../infrastructure/database/schema';
import { getOrSetCached, invalidateCached } from '../../infrastructure/cache/readThroughCache';
import type { Denomination } from './denominations';
import type { LedgerAccount } from './ledgerAccount';
import { fifoBalance, remainingOfGrant as remainingOfGrantIn, type ExpiryRow } from './ledgerExpiry';
import { createLedgerHolds, HOLD_KINDS, type LedgerHolds } from './ledgerHolds';

export interface AccountMovement {
  tenantId: number;
  amount: number;
  /** Idempotency key: unique per (tenant, denomination). */
  reference: string;
  memo: string;
  metadata?: Record<string, unknown>;
  /** A grant's expiry: after it the unspent remainder stops counting. Ignored on a debit. */
  expiresAt?: Date | null;
  /** The row's kind when it is not the default `grant` / `spend` (a clawback is a `refund`). */
  entryKind?: 'grant' | 'spend' | 'refund';
}

export interface AccountStatementRow {
  id: number;
  amount: number;
  kind: string;
  memo: string | null;
  occurredAt: string;
}

export interface AccountLedger extends LedgerHolds {
  /** `now` decides what has lapsed when the value is (re)computed; a cached value is served as is. */
  balance(db: Db, env: Env | undefined, tenantId: number, account: LedgerAccount, now?: Date): Promise<number>;
  /** Add to the balance. False when `reference` was already applied. */
  credit(db: Db, env: Env, account: LedgerAccount, input: AccountMovement): Promise<boolean>;
  /** Take from the balance. False when `reference` was already applied. */
  debit(db: Db, env: Env, account: LedgerAccount, input: AccountMovement): Promise<boolean>;
  /** What is left of ONE grant (by its reference) after FIFO consumption; 0 once expired. */
  remainingOfGrant(db: Db, tenantId: number, account: LedgerAccount, grantReference: string, now?: Date): Promise<number>;
  /** Newest first. */
  statement(db: Db, tenantId: number, account: LedgerAccount, limit?: number): Promise<AccountStatementRow[]>;
}

const asDate = (value: unknown): Date => (value instanceof Date ? value : new Date(String(value)));
const holdKindsSql = sql.raw(HOLD_KINDS.map((kind) => `'${kind}'`).join(', '));

/**
 * THE BALANCE RULE's SQL, shared by the one-account read below and the batched
 * many-tenant read (`tenantBalances.ts`): the three aggregates a balance needs.
 */
export function balanceAggregateFields(now: Date) {
  return {
    // Everything that is not a hold row: the plain SUM when nothing expires.
    total: sql<string>`coalesce(sum(${ledgerEntries.amount}) filter (where ${ledgerEntries.entryKind} not in (${holdKindsSql})), 0)`,
    // Expiring grants present? Then the SUM is wrong and the FIFO replay is needed.
    expiring: sql<string>`count(*) filter (where ${ledgerEntries.expiresAt} is not null and ${ledgerEntries.amount} > 0 and ${ledgerEntries.entryKind} not in (${holdKindsSql}))`,
    // Holds (and their releases) that have not lapsed. A live release cancels its hold;
    // a lapsed pair is ignored — the lazy release.
    holds: sql<string>`coalesce(sum(${ledgerEntries.amount}) filter (where ${ledgerEntries.entryKind} in (${holdKindsSql}) and ${ledgerEntries.expiresAt} > ${now.toISOString()}::timestamp), 0)`,
  };
}

/** The columns an expiring balance replays, and their mapping to an {@link ExpiryRow}. */
export const movementFields = {
  id: ledgerEntries.id,
  amount: ledgerEntries.amount,
  reference: ledgerEntries.reference,
  occurredAt: ledgerEntries.occurredAt,
  expiresAt: ledgerEntries.expiresAt,
};
export const toExpiryRow = (row: { id: unknown; amount: unknown; reference: string | null; occurredAt: unknown; expiresAt: unknown }): ExpiryRow => ({
  id: Number(row.id),
  amount: Math.round(Number(row.amount)),
  reference: row.reference,
  occurredAt: asDate(row.occurredAt),
  expiresAt: row.expiresAt == null ? null : asDate(row.expiresAt),
});

/** One account's balance from its aggregates: the SUM, or the FIFO replay when a grant expires; plus live holds. */
export async function settleBalance(
  aggregate: { total?: string | null; expiring?: string | null; holds?: string | null } | undefined,
  loadMovements: () => Promise<ExpiryRow[]>,
  now: Date,
): Promise<number> {
  const holds = Math.round(Number(aggregate?.holds ?? 0));
  if (Number(aggregate?.expiring ?? 0) > 0) return fifoBalance(await loadMovements(), now).balance + holds;
  return Math.round(Number(aggregate?.total ?? 0)) + holds;
}

export function accountLedger(
  denomination: Denomination,
  cachePrefix: string,
  /** Override only to keep a pre-existing cache key stable. */
  cacheKeyOf: (tenantId: number, account: LedgerAccount) => string =
    (tenantId, account) => `${cachePrefix}:balance:${tenantId}:${account.kind}:${account.ref}`,
): AccountLedger {
  const where = (tenantId: number, account: LedgerAccount) => and(
    eq(ledgerEntries.tenantId, tenantId),
    eq(ledgerEntries.accountKind, account.kind),
    eq(ledgerEntries.accountRef, account.ref),
    eq(ledgerEntries.denomination, denomination),
  );

  async function append(
    db: Db, env: Env, account: LedgerAccount,
    row: { tenantId: number; amount: number; entryKind: string; reference: string; memo: string; metadata?: Record<string, unknown>; expiresAt?: Date | null },
  ): Promise<boolean> {
    const inserted = await db.insert(ledgerEntries).values({
      tenantId: row.tenantId,
      accountKind: account.kind,
      accountRef: account.ref,
      denomination,
      amount: String(row.amount),
      entryKind: row.entryKind,
      reference: row.reference,
      memo: row.memo,
      metadata: row.metadata ?? null,
      expiresAt: row.expiresAt ?? null,
    }).onConflictDoNothing().returning({ id: ledgerEntries.id });

    if (inserted.length === 0) return false;
    await invalidateCached(env, cacheKeyOf(row.tenantId, account));
    return true;
  }

  async function move(db: Db, env: Env, account: LedgerAccount, input: AccountMovement, sign: 1 | -1): Promise<boolean> {
    const amount = Math.ceil(input.amount);
    if (amount <= 0) return false;
    return append(db, env, account, {
      tenantId: input.tenantId,
      amount: sign * amount,
      entryKind: input.entryKind ?? (sign > 0 ? 'grant' : 'spend'),
      reference: input.reference,
      memo: input.memo,
      metadata: input.metadata,
      expiresAt: sign > 0 ? input.expiresAt : null,
    });
  }

  /** The movements an expiring balance replays: everything but the hold rows. */
  async function loadMovements(db: Db, tenantId: number, account: LedgerAccount): Promise<ExpiryRow[]> {
    const rows = await db
      .select(movementFields)
      .from(ledgerEntries)
      .where(and(where(tenantId, account), notInArray(ledgerEntries.entryKind, [...HOLD_KINDS])))
      .orderBy(asc(ledgerEntries.occurredAt), asc(ledgerEntries.id));
    return rows.map(toExpiryRow);
  }

  async function readBalance(db: Db, tenantId: number, account: LedgerAccount, now: Date): Promise<number> {
    const [row] = await db.select(balanceAggregateFields(now)).from(ledgerEntries).where(where(tenantId, account));
    return settleBalance(row, () => loadMovements(db, tenantId, account), now);
  }

  const balance: AccountLedger['balance'] = (db, env, tenantId, account, now) =>
    getOrSetCached(env, cacheKeyOf(tenantId, account), () => readBalance(db, tenantId, account, now ?? new Date()), { kvTtlSeconds: 30 });

  const holds = createLedgerHolds(denomination, {
    append,
    balance,
    spend: (db, env, account, row) => move(db, env, account, row, -1),
  });

  return {
    balance,
    credit: (db, env, account, input) => move(db, env, account, input, 1),
    debit: (db, env, account, input) => move(db, env, account, input, -1),
    ...holds,
    async remainingOfGrant(db, tenantId, account, grantReference, now = new Date()) {
      return remainingOfGrantIn(await loadMovements(db, tenantId, account), grantReference, now);
    },
    async statement(db, tenantId, account, limit = 50) {
      const rows = await db
        .select({
          id: ledgerEntries.id,
          amount: ledgerEntries.amount,
          entryKind: ledgerEntries.entryKind,
          memo: ledgerEntries.memo,
          occurredAt: ledgerEntries.occurredAt,
        })
        .from(ledgerEntries)
        .where(where(tenantId, account))
        .orderBy(desc(ledgerEntries.occurredAt), desc(ledgerEntries.id))
        .limit(Math.min(Math.max(limit, 1), 200));

      return rows.map((row) => ({
        id: Number(row.id),
        amount: Math.round(Number(row.amount)),
        kind: row.entryKind,
        memo: row.memo,
        occurredAt: asDate(row.occurredAt).toISOString(),
      }));
    },
  };
}
