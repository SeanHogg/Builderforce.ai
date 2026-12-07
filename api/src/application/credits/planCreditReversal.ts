/**
 * A REFUNDED PLAN INVOICE — what happens to the period's AI-credit grant.
 *
 * THE RULE (decided 2026-12-07, admin refunds):
 *  - Only a FULL refund of a period's invoice revokes anything. A partial refund of a
 *    subscription invoice is goodwill on a period that was served: the grant stands.
 *  - The revocation is PRO RATA to the period still to run, and never more than is unspent:
 *    `min(unspent of that grant, round(grant × time left ÷ period length))`. Credits already
 *    used were a cost we incurred, so they are not clawed back into a negative balance; the
 *    part of the period already elapsed is treated as delivered.
 *  - A lapsed period (the grant expired at period end) revokes nothing.
 *  - The entry is ONE `refund` keyed `plan-credits:<invoice>:reversal`, so a redelivered
 *    webhook revokes once.
 *
 * The webhook names the invoice and the customer (`PLAN_INVOICE_REVERSAL_KIND`); the tenant is
 * resolved from the customer, the same lookup the grant itself used.
 */
import { and, eq } from 'drizzle-orm';
import type { Db } from '../../infrastructure/database/connection';
import type { Env } from '../../env';
import { ledgerEntries, tenants } from '../../infrastructure/database/schema';
import { AI_CREDITS } from '../kernel/denominations';
import { aiCreditsWallet } from './creditLedger';
import { planCreditReference } from './planCreditGrant';

/** Pure: credits to revoke for a fully refunded period. */
export function planGrantRevocation(input: {
  grantedCredits: number;
  unspentCredits: number;
  grantedAt: Date;
  periodEnd: Date;
  now: Date;
}): number {
  const length = input.periodEnd.getTime() - input.grantedAt.getTime();
  const left = input.periodEnd.getTime() - input.now.getTime();
  if (length <= 0 || left <= 0) return 0;
  const share = Math.round(input.grantedCredits * Math.min(1, left / length));
  return Math.max(0, Math.min(Math.round(input.unspentCredits), share));
}

/** The `PURCHASE_REVERSERS` row for a fully refunded plan invoice. Null when it names nothing we granted. */
export async function reversePlanInvoiceGrant(
  db: Db,
  env: Env,
  input: { metadata: Record<string, string>; now?: Date },
): Promise<boolean | null> {
  const { invoiceId, customerId } = input.metadata;
  if (!invoiceId || !customerId) return null;
  const [tenant] = await db.select({ id: tenants.id }).from(tenants).where(eq(tenants.externalCustomerId, customerId)).limit(1);
  if (!tenant) return null;
  const reference = planCreditReference(invoiceId);
  const [grant] = await db
    .select({ amount: ledgerEntries.amount, occurredAt: ledgerEntries.occurredAt, expiresAt: ledgerEntries.expiresAt })
    .from(ledgerEntries)
    .where(and(
      eq(ledgerEntries.tenantId, tenant.id),
      eq(ledgerEntries.denomination, AI_CREDITS),
      eq(ledgerEntries.reference, reference),
    ))
    .limit(1);
  if (!grant?.expiresAt) return null;
  const now = input.now ?? new Date();
  const credits = planGrantRevocation({
    grantedCredits: Number(grant.amount),
    unspentCredits: await aiCreditsWallet.remainingOfGrant(db, tenant.id, reference, now),
    grantedAt: new Date(grant.occurredAt),
    periodEnd: new Date(grant.expiresAt),
    now,
  });
  if (credits <= 0) return false;
  return aiCreditsWallet.debit(db, env, {
    tenantId: tenant.id,
    amount: credits,
    reference: `${reference}:reversal`,
    memo: 'Refund — monthly plan AI credits',
    metadata: { kind: 'reversal', invoiceId },
    entryKind: 'refund',
  });
}
