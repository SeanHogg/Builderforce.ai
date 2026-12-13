/**
 * A WORKSPACE'S BILLING HISTORY — the ledger and the processor, merged into one newest-first list.
 *
 *   mergeBillingHistory  pure: ledger rows + Stripe charges + invoices in, the rows out (tested)
 *   loadBillingHistory   reads the three sources and calls it
 *
 * Ledger side (every denomination of the workspace's own accounts, holds excluded): grants, packs,
 * API top-ups, auto-reloads, refunds/reversals and adjustments are listed one by one; SPENDS are
 * summarised per month and denomination with the API statement's own fold (`composeStatement`),
 * so the "debits by reason" here and on the monthly statement cannot disagree.
 *
 * Stripe side: every charge of the workspace's customers is a row (amount, status, refunded,
 * refundable, paymentRef). An invoice is folded into its charge's row; an invoice with no charge
 * (unpaid, $0) stands on its own. A charge whose payment funded a ledger grant carries that
 * grant as its `clawback`, so the refund dialog can show what the refund will take back.
 */
import { and, desc, eq, notInArray, sql } from 'drizzle-orm';
import type { BillingHistoryKind, BillingHistoryRow, RefundClawback, TenantBillingHistory } from '@builderforce/operations-contract';
import type { Env } from '../../../env';
import type { Db } from '../../../infrastructure/database/connection';
import { ledgerEntries } from '../../../infrastructure/database/schema';
import type { StripeInvoiceFacts, StripePaymentFacts } from '../../../infrastructure/payment/stripeTenantPayments';
import { nonEmptyStr } from '../../../domain/shared/coerce';
import { reportCaughtError } from '../../observability/caughtErrorReporter';
import { composeStatement, statementMonthBounds, type StatementMovement } from '../../billing/apiWallet/apiStatement';
import { HOLD_KINDS } from '../../kernel/ledgerHolds';
import { loadTenantPaymentIdentity, paymentBelongsToTenant, tenantPaymentsGateway } from './tenantPaymentIdentity';

const SOURCE = 'application/admin/tenantDetail/billingHistory.ts';
/** Individual (non-spend) ledger rows read; the drawer shows history, not an export. */
const LEDGER_ROW_LIMIT = 300;
/** Ledger-funded payments with no customer (guest checkout) looked up one by one, at most. */
const GUEST_PAYMENT_LOOKUPS = 20;

/** One non-spend ledger movement. */
export interface LedgerMovementRow {
  id: number;
  denomination: string;
  entryKind: string;
  amount: number;
  memo: string | null;
  occurredAt: string;
  metadata: Record<string, unknown> | null;
}

/** One month's spends in one denomination, by reason. */
export interface LedgerSpendBucket {
  month: string;
  denomination: string;
  reason: string | null;
  amount: number;
}

const paymentRefOf = (row: LedgerMovementRow): string | null => {
  const ref = row.metadata?.['paymentRef'];
  return nonEmptyStr(ref) ?? null;
};

function ledgerKind(row: LedgerMovementRow): BillingHistoryKind {
  if (row.entryKind === 'refund') return 'refund';
  if (row.entryKind !== 'grant') return 'adjustment';
  const kind = row.metadata?.['kind'];
  if (kind === 'plan') return 'plan_grant';
  if (kind === 'pack') return 'pack';
  if (kind === 'topup') return row.metadata?.['autoReload'] ? 'auto_reload' : 'top_up';
  return 'grant';
}

const ledgerRow = (row: LedgerMovementRow): BillingHistoryRow => ({
  id: `ledger:${row.id}`,
  source: 'ledger',
  kind: ledgerKind(row),
  occurredAt: row.occurredAt,
  denomination: row.denomination,
  amount: row.amount,
  currency: null,
  status: null,
  refundedCents: 0,
  refundable: false,
  remainingRefundableCents: 0,
  paymentRef: paymentRefOf(row),
  description: row.memo,
});

/** The month's spends per denomination, folded by the API statement's own arithmetic. */
function usageRows(spends: readonly LedgerSpendBucket[]): BillingHistoryRow[] {
  const groups = new Map<string, StatementMovement[]>();
  for (const spend of spends) {
    const key = `${spend.month}|${spend.denomination}`;
    groups.set(key, [...(groups.get(key) ?? []), { entryKind: 'spend', reason: spend.reason, cents: spend.amount }]);
  }
  return [...groups.entries()].map(([key, movements]) => {
    const [month, denomination] = key.split('|') as [string, string];
    const statement = composeStatement(month, 0, movements);
    const total = statement.debits.reduce((sum, debit) => sum + debit.amountCents, 0);
    // A month's summary sorts at the END of its month (or now, for the month in progress).
    const end = statementMonthBounds(month)?.end ?? new Date();
    return {
      id: `usage:${month}:${denomination}`,
      source: 'ledger',
      kind: 'usage',
      occurredAt: new Date(end.getTime() - 1).toISOString(),
      denomination,
      amount: -total,
      currency: null,
      status: null,
      refundedCents: 0,
      refundable: false,
      remainingRefundableCents: 0,
      paymentRef: null,
      description: month,
      debits: statement.debits.map((debit) => ({ reason: debit.reason, amount: debit.amountCents })),
    } satisfies BillingHistoryRow;
  });
}

function chargeRow(charge: StripePaymentFacts, invoice: StripeInvoiceFacts | undefined, clawback: RefundClawback | null): BillingHistoryRow {
  const remaining = Math.max(0, charge.amountCents - charge.amountRefundedCents);
  const refundable = charge.status === 'succeeded' && !charge.disputed && remaining > 0;
  return {
    id: `charge:${charge.chargeId}`,
    source: 'stripe',
    kind: invoice || charge.invoiceId ? 'subscription_payment' : 'one_off_payment',
    occurredAt: charge.createdAt,
    denomination: null,
    amount: charge.amountCents,
    currency: charge.currency,
    status: charge.amountRefundedCents >= charge.amountCents && charge.amountCents > 0 ? 'refunded' : charge.status,
    refundedCents: charge.amountRefundedCents,
    refundable,
    remainingRefundableCents: refundable ? remaining : 0,
    paymentRef: charge.paymentRef,
    description: invoice?.number ?? charge.description,
    hostedInvoiceUrl: invoice?.hostedInvoiceUrl ?? null,
    clawback,
  };
}

const invoiceRow = (invoice: StripeInvoiceFacts): BillingHistoryRow => ({
  id: `invoice:${invoice.id}`,
  source: 'stripe',
  kind: 'invoice',
  occurredAt: invoice.createdAt,
  denomination: null,
  amount: invoice.amountDueCents,
  currency: invoice.currency,
  status: invoice.status,
  refundedCents: 0,
  refundable: false,
  remainingRefundableCents: 0,
  paymentRef: null,
  description: invoice.number,
  hostedInvoiceUrl: invoice.hostedInvoiceUrl,
});

/** The grant a payment funded, as the clawback its refund will write. */
function clawbackOf(grants: ReadonlyMap<string, LedgerMovementRow>, charge: StripePaymentFacts, invoice: StripeInvoiceFacts | undefined): RefundClawback | null {
  const grant = grants.get(charge.paymentRef) ?? (invoice ? grants.get(`invoice:${invoice.id}`) : undefined);
  if (!grant) return null;
  return { denomination: grant.denomination, units: grant.amount, rule: grant.metadata?.['kind'] === 'plan' ? 'plan_period' : 'pack' };
}

/** Pure: the merged history, newest first (ties: Stripe before ledger, then by id, so the order is stable). */
export function mergeBillingHistory(input: {
  ledger: readonly LedgerMovementRow[];
  spends: readonly LedgerSpendBucket[];
  charges: readonly StripePaymentFacts[];
  invoices: readonly StripeInvoiceFacts[];
}): BillingHistoryRow[] {
  const grants = new Map<string, LedgerMovementRow>();
  for (const row of input.ledger) {
    if (row.entryKind !== 'grant') continue;
    const ref = paymentRefOf(row);
    if (ref) grants.set(ref, row);
    const invoiceId = row.metadata?.['invoiceId'];
    if (typeof invoiceId === 'string') grants.set(`invoice:${invoiceId}`, row);
  }
  const invoiceById = new Map(input.invoices.map((invoice) => [invoice.id, invoice]));
  const invoiceByCharge = new Map(input.invoices.filter((invoice) => invoice.chargeId).map((invoice) => [invoice.chargeId!, invoice]));
  const usedInvoices = new Set<string>();
  const seenCharges = new Set<string>();
  const rows: BillingHistoryRow[] = [];

  for (const charge of input.charges) {
    if (seenCharges.has(charge.chargeId)) continue;
    seenCharges.add(charge.chargeId);
    const invoice = invoiceByCharge.get(charge.chargeId) ?? (charge.invoiceId ? invoiceById.get(charge.invoiceId) : undefined);
    if (invoice) usedInvoices.add(invoice.id);
    rows.push(chargeRow(charge, invoice, clawbackOf(grants, charge, invoice)));
  }
  for (const invoice of input.invoices) if (!usedInvoices.has(invoice.id)) rows.push(invoiceRow(invoice));
  rows.push(...input.ledger.map(ledgerRow), ...usageRows(input.spends));

  return rows.sort((a, b) =>
    b.occurredAt.localeCompare(a.occurredAt)
    || (a.source === b.source ? 0 : a.source === 'stripe' ? -1 : 1)
    || a.id.localeCompare(b.id));
}

/** The workspace's own ledger rows: individual non-spend movements, and spends grouped by month. */
async function loadLedger(db: Db, tenantId: number): Promise<{ ledger: LedgerMovementRow[]; spends: LedgerSpendBucket[] }> {
  const own = and(eq(ledgerEntries.tenantId, tenantId), notInArray(ledgerEntries.entryKind, [...HOLD_KINDS]));
  const month = sql<string>`to_char(date_trunc('month', ${ledgerEntries.occurredAt}), 'YYYY-MM')`;
  const reason = sql<string | null>`${ledgerEntries.metadata}->>'reason'`;
  const [movements, spends] = await Promise.all([
    db.select({
      id: ledgerEntries.id,
      denomination: ledgerEntries.denomination,
      entryKind: ledgerEntries.entryKind,
      amount: ledgerEntries.amount,
      memo: ledgerEntries.memo,
      occurredAt: ledgerEntries.occurredAt,
      metadata: ledgerEntries.metadata,
    })
      .from(ledgerEntries)
      .where(and(own, sql`${ledgerEntries.entryKind} <> 'spend'`))
      .orderBy(desc(ledgerEntries.occurredAt), desc(ledgerEntries.id))
      .limit(LEDGER_ROW_LIMIT),
    db.select({ month, denomination: ledgerEntries.denomination, reason, total: sql<string>`sum(${ledgerEntries.amount})` })
      .from(ledgerEntries)
      .where(and(own, eq(ledgerEntries.entryKind, 'spend')))
      .groupBy(month, ledgerEntries.denomination, reason),
  ]);
  return {
    ledger: movements.map((row) => ({
      id: Number(row.id),
      denomination: row.denomination,
      entryKind: row.entryKind,
      amount: Math.round(Number(row.amount)),
      memo: row.memo,
      occurredAt: new Date(row.occurredAt).toISOString(),
      metadata: (row.metadata as Record<string, unknown> | null) ?? null,
    })),
    spends: spends.map((row) => ({ month: row.month, denomination: row.denomination, reason: row.reason, amount: Math.round(Number(row.total)) })),
  };
}

export async function loadBillingHistory(env: Env, db: Db, tenantId: number): Promise<TenantBillingHistory | null> {
  const identity = await loadTenantPaymentIdentity(db, tenantId);
  if (!identity) return null;
  const gateway = tenantPaymentsGateway(env);
  const { ledger, spends } = await loadLedger(db, tenantId);
  let charges: StripePaymentFacts[] = [];
  let invoices: StripeInvoiceFacts[] = [];
  let stripeAvailable = Boolean(gateway);
  if (gateway) {
    try {
      const lists = await Promise.all(identity.customerIds.map(async (customerId) => ({
        charges: await gateway.listCharges(customerId),
        invoices: await gateway.listInvoices(customerId),
      })));
      charges = lists.flatMap((list) => list.charges);
      invoices = lists.flatMap((list) => list.invoices);
      // A pack paid by guest checkout is under no customer of ours: read it by the ref its grant kept.
      const listed = new Set(charges.map((charge) => charge.paymentRef));
      const guestRefs = [...new Set(ledger.map(paymentRefOf).filter((ref): ref is string => Boolean(ref) && !listed.has(ref!)))]
        .slice(0, GUEST_PAYMENT_LOOKUPS);
      const guests = await Promise.all(guestRefs.map((ref) => gateway.retrievePayment(ref)));
      charges.push(...guests.filter((payment): payment is StripePaymentFacts => Boolean(payment && paymentBelongsToTenant(payment, identity))));
    } catch (error) {
      reportCaughtError(error, { source: SOURCE, operation: 'loadBillingHistory', level: 'warning', context: { tenantId } });
      stripeAvailable = false;
    }
  }
  return { tenantId, rows: mergeBillingHistory({ ledger, spends, charges, invoices }), stripeAvailable };
}

