/**
 * The per-UTC-day total of the `spend` entries on one ledger account in one denomination.
 *
 * The consumption meters for AI credits and container minutes both answer "how much did
 * this account spend per day since `since`?" of the same `ledger_entries` table, and the
 * shape of the answer is the contract `densifyDaily` expects (`YYYY-MM-DD` keys, whole
 * non-negative numbers, sparse), the same as `dailyTenantCounts`. One scan here, so a
 * meter's total and its sparkline can never be cut differently.
 *
 * A spend is stored negative; the result is positive.
 */
import { and, eq, gte, sql } from 'drizzle-orm';
import type { Db } from '../../infrastructure/database/connection';
import { ledgerEntries } from '../../infrastructure/database/schema';
import type { DailyCount } from '../shared/dailyTenantCounts';
import type { Denomination } from './denominations';
import type { LedgerAccount } from './ledgerAccount';

export async function dailyLedgerSpend(
  db: Db,
  input: { tenantId: number; account: LedgerAccount; denomination: Denomination; since: Date },
): Promise<DailyCount[]> {
  const dayExpr = sql<string>`to_char(${ledgerEntries.occurredAt}, 'YYYY-MM-DD')`;
  const rows = await db
    .select({ day: dayExpr, spent: sql<string>`coalesce(-sum(${ledgerEntries.amount}), 0)` })
    .from(ledgerEntries)
    .where(and(
      eq(ledgerEntries.tenantId, input.tenantId),
      eq(ledgerEntries.accountKind, input.account.kind),
      eq(ledgerEntries.accountRef, input.account.ref),
      eq(ledgerEntries.denomination, input.denomination),
      eq(ledgerEntries.entryKind, 'spend'),
      gte(ledgerEntries.occurredAt, input.since),
    ))
    .groupBy(dayExpr)
    .orderBy(dayExpr);
  return rows.map((r) => ({ day: r.day, value: Math.max(0, Math.round(Number(r.spent ?? 0))) }));
}
