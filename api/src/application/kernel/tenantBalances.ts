/**
 * MANY TENANTS' PREPAID BALANCES IN ONE READ — the batched form of `accountLedger`'s
 * one-account `balance()`, for a list that shows a balance per row (the superadmin
 * workspace directory).
 *
 * Calling `wallet.balance()` once per row is one (cached) query per tenant per
 * denomination: an N+1 on a 500-row page. This reads the same aggregates
 * (`accountLedger.balanceAggregateFields`, the one balance rule) grouped by
 * (tenant, denomination) in ONE query, and replays the FIFO only for the accounts that
 * hold an expiring grant, in one second query.
 *
 * Uncached on purpose: an operator reading the directory wants the ledger as it is.
 */
import { and, asc, eq, inArray, notInArray, sql } from 'drizzle-orm';
import type { Db } from '../../infrastructure/database/connection';
import { ledgerEntries } from '../../infrastructure/database/schema';
import { balanceAggregateFields, movementFields, settleBalance, toExpiryRow } from './accountLedger';
import type { Denomination } from './denominations';
import type { ExpiryRow } from './ledgerExpiry';
import { HOLD_KINDS } from './ledgerHolds';

/** denomination → tenant id → balance (whole units of the denomination). Absent = 0. */
export type TenantBalances = Map<Denomination, Map<number, number>>;

/** The tenant's own account (`kind = 'tenant'`, `ref = tenant id`) in one of `denominations`. */
function tenantAccounts(denominations: readonly Denomination[], tenantIds: readonly number[]) {
  return and(
    inArray(ledgerEntries.tenantId, [...tenantIds]),
    eq(ledgerEntries.accountKind, 'tenant'),
    eq(ledgerEntries.accountRef, sql`${ledgerEntries.tenantId}::text`),
    inArray(ledgerEntries.denomination, [...denominations]),
  );
}

const accountKey = (tenantId: number, denomination: string) => `${denomination}:${tenantId}`;

export async function tenantWalletBalances(
  db: Db,
  denominations: readonly Denomination[],
  tenantIds: readonly number[],
  now: Date = new Date(),
): Promise<TenantBalances> {
  const out: TenantBalances = new Map(denominations.map((denomination) => [denomination, new Map<number, number>()]));
  if (tenantIds.length === 0 || denominations.length === 0) return out;

  const aggregates = await db
    .select({ tenantId: ledgerEntries.tenantId, denomination: ledgerEntries.denomination, ...balanceAggregateFields(now) })
    .from(ledgerEntries)
    .where(tenantAccounts(denominations, tenantIds))
    .groupBy(ledgerEntries.tenantId, ledgerEntries.denomination);

  const expiring = aggregates.filter((row) => Number(row.expiring) > 0);
  const movements = new Map<string, ExpiryRow[]>();
  if (expiring.length > 0) {
    const rows = await db
      .select({ tenantId: ledgerEntries.tenantId, denomination: ledgerEntries.denomination, ...movementFields })
      .from(ledgerEntries)
      .where(and(
        tenantAccounts(denominations, [...new Set(expiring.map((row) => Number(row.tenantId)))]),
        notInArray(ledgerEntries.entryKind, [...HOLD_KINDS]),
      ))
      .orderBy(asc(ledgerEntries.occurredAt), asc(ledgerEntries.id));
    for (const row of rows) {
      const key = accountKey(Number(row.tenantId), row.denomination);
      movements.set(key, movements.get(key) ?? []).get(key)!.push(toExpiryRow(row));
    }
  }

  for (const row of aggregates) {
    const tenantId = Number(row.tenantId);
    const balance = await settleBalance(row, async () => movements.get(accountKey(tenantId, row.denomination)) ?? [], now);
    out.get(row.denomination as Denomination)?.set(tenantId, balance);
  }
  return out;
}
