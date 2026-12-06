/**
 * AI credits SPENT, per day: what the `ai_credits` consumption meter fills against.
 *
 * Read from the same ledger account the wallet debits (`aiCreditsWallet`: the tenant's own
 * account in the `ai_credits` denomination), so the credits a member sees spent equal the
 * credits that left their balance.
 */
import type { Db } from '../../infrastructure/database/connection';
import type { DailyCount } from '../shared/dailyTenantCounts';
import { AI_CREDITS } from '../kernel/denominations';
import { dailyLedgerSpend } from '../kernel/dailyLedgerSpend';
import type { LedgerAccount } from '../kernel/ledgerAccount';

/** The account `prepaidBalance` holds a tenant's credits in. */
const creditAccount = (tenantId: number): LedgerAccount => ({ kind: 'tenant', ref: String(tenantId) });

/** Credits the tenant spent per UTC day since `since` (sparse; the meter zero-fills quiet days). */
export function dailyTenantCreditSpend(db: Db, tenantId: number, since: Date): Promise<DailyCount[]> {
  return dailyLedgerSpend(db, { tenantId, account: creditAccount(tenantId), denomination: AI_CREDITS, since });
}
