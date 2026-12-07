import { describe, expect, it } from 'vitest';
import type { StripeInvoiceFacts, StripePaymentFacts } from '../../../infrastructure/payment/stripeTenantPayments';
import { mergeBillingHistory, type LedgerMovementRow } from './billingHistory';

const charge = (id: string, createdAt: string, over: Partial<StripePaymentFacts> = {}): StripePaymentFacts => ({
  chargeId: id, paymentIntentId: `pi_${id}`, paymentRef: `pi_${id}`, customerId: 'cus_1', amountCents: 1_000, amountRefundedCents: 0,
  currency: 'usd', status: 'succeeded', disputed: false, createdAt, description: null, invoiceId: null, metadata: {}, ...over,
});
const invoice = (id: string, createdAt: string, chargeId: string | null): StripeInvoiceFacts => ({
  id, number: `INV-${id}`, status: chargeId ? 'paid' : 'open', amountDueCents: 1_200, amountPaidCents: 0, currency: 'usd', createdAt,
  chargeId, billingReason: 'subscription_cycle', hostedInvoiceUrl: null,
});
const grant = (id: number, occurredAt: string, metadata: Record<string, unknown>): LedgerMovementRow => ({
  id, denomination: 'api_usd', entryKind: 'grant', amount: 2_000, memo: 'API top-up', occurredAt, metadata,
});

describe('mergeBillingHistory', () => {
  const rows = mergeBillingHistory({
    ledger: [grant(1, '2026-11-02T00:00:00.000Z', { kind: 'topup', paymentRef: 'pi_b' })],
    spends: [{ month: '2026-11', denomination: 'api_usd', reason: 'tokens', amount: -300 }, { month: '2026-11', denomination: 'api_usd', reason: 'request_fee', amount: -50 }],
    charges: [
      charge('a', '2026-10-01T00:00:00.000Z', { amountRefundedCents: 1_000 }),
      charge('b', '2026-11-02T00:00:00.000Z', { amountCents: 2_000, amountRefundedCents: 500 }),
    ],
    invoices: [invoice('in_a', '2026-10-01T00:00:00.000Z', 'a'), invoice('in_open', '2026-12-01T00:00:00.000Z', null)],
  });

  it('orders newest first, Stripe before ledger on the same instant, with the month summary at month end', () => {
    expect(rows.map((row) => row.id)).toEqual([
      'invoice:in_open', 'usage:2026-11:api_usd', 'charge:b', 'ledger:1', 'charge:a',
    ]);
  });

  it('folds an invoice into its charge and reports refunds and what is left to refund', () => {
    const a = rows.find((row) => row.id === 'charge:a')!;
    expect(a).toMatchObject({ kind: 'subscription_payment', description: 'INV-in_a', status: 'refunded', refundable: false });
    const b = rows.find((row) => row.id === 'charge:b')!;
    expect(b).toMatchObject({ refundable: true, remainingRefundableCents: 1_500, paymentRef: 'pi_b', clawback: { denomination: 'api_usd', units: 2_000, rule: 'pack' } });
  });

  it('summarises spends with the statement fold, by reason', () => {
    const usage = rows.find((row) => row.kind === 'usage')!;
    expect(usage).toMatchObject({ amount: -350, debits: [{ reason: 'tokens', amount: 300 }, { reason: 'request_fee', amount: 50 }] });
  });
});
