/**
 * The READ side of payouts: what has left an account, and what is left to send.
 * The write side (connect a destination, send money) is `PayoutAccountService`.
 */

import { and, desc, eq, sql, type SQL } from 'drizzle-orm';
import type { Db } from '../../infrastructure/database/connection';
import { ledgerEntries } from '../../infrastructure/database/schema';
import { acrossTenants, scopedToTenant } from '../../infrastructure/database/tenantScope';
import { USD_CENTS } from '../kernel/denominations';
import type { LedgerAccount } from '../kernel/ledgerAccount';

export interface PayoutRecord {
  id: number;
  amountCents: number;
  status: string;
  provider: string;
  reference: string | null;
  memo: string | null;
  externalRef: string | null;
  occurredAtISO: string;
}

/** What a person is owed, what has left, and what is left to send. */
export interface PayoutBalance {
  earnedCents: number;
  paidCents: number;
  availableCents: number;
}

/** Earned − paid, floored at zero. The ONE arithmetic, shared by the workspace
 *  balance and the person-level one, so "available" cannot mean two things. */
export function payoutBalance(earnedCents: number, paidCents: number): PayoutBalance {
  return { earnedCents, paidCents, availableCents: Math.max(0, earnedCents - paidCents) };
}

/**
 * The `payout` rows on one account.
 *
 * `tenantId` null reads EVERY workspace, which is only honest for a PERSON: money
 * follows the person (an associate referred into five workspaces has one bank
 * account), and the access predicate is `account_ref = <that person>`. A workspace
 * or partner account belongs to one tenant, so asking for it everywhere is a bug,
 * and it throws rather than quietly reading another workspace's balance.
 */
function payoutRowsOf(tenantId: number | null, account: LedgerAccount): SQL | undefined {
  if (tenantId == null && account.kind !== 'user') {
    throw new Error(`A ${account.kind} account belongs to one workspace; it has no cross-workspace payouts`);
  }
  return and(
    eq(ledgerEntries.accountKind, account.kind),
    eq(ledgerEntries.accountRef, account.ref),
    eq(ledgerEntries.entryKind, 'payout'),
    eq(ledgerEntries.denomination, USD_CENTS),
  );
}

/** The tenant scope (or the person's own rows across tenants) applied to one predicate. */
const scoped = (tenantId: number | null, predicate: SQL | undefined) => tenantId == null
  ? acrossTenants(ledgerEntries, 'subject_own_rows', predicate)
  : scopedToTenant(ledgerEntries, tenantId, predicate);

/** Money that has actually left THIS workspace, newest first. `tenantId` null =
 *  every workspace, for a person's account only (see `payoutRowsOf`). */
export async function listPayoutRecords(db: Db, tenantId: number | null, account: LedgerAccount, limit = 50): Promise<PayoutRecord[]> {
  // Build the scope first: a cross-workspace read by a non-person account is
  // refused before any statement is started.
  const where = scoped(tenantId, payoutRowsOf(tenantId, account));
  const rows = await db.select().from(ledgerEntries)
    .where(where)
    .orderBy(desc(ledgerEntries.occurredAt))
    .limit(Math.min(200, Math.max(1, limit)));
  return rows.map((row) => {
    const metadata = (row.metadata ?? {}) as Record<string, unknown>;
    return {
      id: row.id,
      amountCents: Math.round(Math.abs(Number(row.amount) || 0)),
      status: typeof metadata.status === 'string' ? metadata.status : 'paid',
      provider: typeof metadata.provider === 'string' ? metadata.provider : 'unknown',
      reference: row.reference,
      memo: row.memo,
      externalRef: typeof metadata.externalRef === 'string' ? metadata.externalRef : null,
      occurredAtISO: row.occurredAt.toISOString(),
    };
  });
}

/**
 * Total already paid out of this workspace TO A BANK, in cents. One indexed SUM,
 * never a fetch-and-add.
 *
 * ── THE `payout` COLLISION THIS FILTERS ─────────────────────────────────────
 * Two different acts write `entry_kind = 'payout'` on the same user account:
 *
 *   · `PayoutAccountService`, when money LEAVES the platform to a person's destination;
 *   · `application/marketplace/milestones.ts`, when an escrow milestone is
 *     RELEASED — which credits the freelancer's in-platform balance and moves
 *     nothing outward.
 *
 * Summing both made an escrow release look like a withdrawal, so it inflated
 * "already paid out" and correspondingly REDUCED `availableCents` — the balance
 * a seller is told they may withdraw. A freelancer who had been released a
 * milestone was shown less money than they held, by exactly the amount they had
 * just earned.
 *
 * The two are separable because escrow stamps its own reference namespace
 * (`escrowLedgerReference` → `escrow:<milestoneId>:<action>`), which nothing else
 * writes. Filtering on it here rather than splitting the entry kind keeps every
 * existing row correct with no backfill: an escrow release IS a payout to the
 * freelancer's balance, it is simply not a withdrawal.
 */
export async function paidOutCents(db: Db, tenantId: number | null, account: LedgerAccount): Promise<number> {
  const own = and(
    payoutRowsOf(tenantId, account),
    sql`(${ledgerEntries.reference} is null or ${ledgerEntries.reference} not like 'escrow:%')`,
  );
  const [row] = await db.select({ total: sql<string>`coalesce(sum(abs(${ledgerEntries.amount})), 0)` })
    .from(ledgerEntries)
    .where(scoped(tenantId, own));
  return Math.round(Number(row?.total ?? 0));
}
