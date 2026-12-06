/**
 * Reads and writes behind the monthly API statement: the month's ledger movements (grouped in ONE
 * statement), the balance before the month, and the `api_statement_sends` claim that dedupes the
 * mail. The only reader of those two shapes; `apiStatement.ts` does the arithmetic.
 */
import { and, eq, gte, lt, notInArray, sql } from 'drizzle-orm';
import type { Db } from '../../../infrastructure/database/connection';
import { apiStatementSends, ledgerEntries } from '../../../infrastructure/database/schema';
import { API_USD } from '../../kernel/denominations';
import { HOLD_KINDS } from '../../kernel/ledgerHolds';
import { composeStatement, statementMonthBounds, type ApiStatement, type StatementMovement } from './apiStatement';

const reasonOf = sql<string | null>`${ledgerEntries.metadata}->>'reason'`;

/** The wallet's rows of one tenant, holds excluded. */
const walletRows = (tenantId: number) => and(
  eq(ledgerEntries.tenantId, tenantId),
  eq(ledgerEntries.denomination, API_USD),
  notInArray(ledgerEntries.entryKind, [...HOLD_KINDS]),
);

/** The statement of `month` (`YYYY-MM`), or null when the text is not a month. */
export async function loadApiStatement(db: Db, tenantId: number, month: string): Promise<ApiStatement | null> {
  const bounds = statementMonthBounds(month);
  if (!bounds) return null;
  const [[opening], movements] = await Promise.all([
    db.select({ total: sql<string>`coalesce(sum(${ledgerEntries.amount}), 0)` })
      .from(ledgerEntries)
      .where(and(walletRows(tenantId), lt(ledgerEntries.occurredAt, bounds.start))),
    db.select({
      entryKind: ledgerEntries.entryKind,
      reason: reasonOf,
      total: sql<string>`sum(${ledgerEntries.amount})`,
    })
      .from(ledgerEntries)
      .where(and(walletRows(tenantId), gte(ledgerEntries.occurredAt, bounds.start), lt(ledgerEntries.occurredAt, bounds.end)))
      .groupBy(ledgerEntries.entryKind, reasonOf),
  ]);
  const rows: StatementMovement[] = movements.map((row) => ({
    entryKind: row.entryKind,
    reason: row.reason,
    cents: Math.round(Number(row.total)),
  }));
  return composeStatement(month, Math.round(Number(opening?.total ?? 0)), rows);
}

/** Claim the statement of a month for sending. False when it was already claimed (sent). */
export async function claimStatementSend(db: Db, tenantId: number, month: string): Promise<boolean> {
  const claimed = await db.insert(apiStatementSends).values({ tenantId, month }).onConflictDoNothing().returning({ month: apiStatementSends.month });
  return claimed.length > 0;
}

/** Give the claim back (the mail reached nobody), so the next trigger tries again. */
export async function releaseStatementSend(db: Db, tenantId: number, month: string): Promise<void> {
  await db.delete(apiStatementSends).where(and(eq(apiStatementSends.tenantId, tenantId), eq(apiStatementSends.month, month)));
}
