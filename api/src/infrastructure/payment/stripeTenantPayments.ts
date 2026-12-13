/**
 * Stripe, READ AND REFUND for one workspace's payments — the superadmin workspace drawer's seam.
 *
 * Lists a customer's charges and invoices, reads one payment by its reference (a payment intent
 * or a charge), and issues a refund. Every call goes through the one Stripe seam (`stripeHttp`),
 * and the refund is keyed: the caller supplies the idempotency key, so a double-clicked refund is
 * refused at the processor instead of paying twice. The shapes are normalised here, so no caller
 * reads a raw Stripe object.
 *
 * Invoice ↔ charge linkage reads the pre-2025 `charge.invoice` / `invoice.charge` fields; on an
 * account pinned to a newer API version they are absent and the rows simply stay unlinked.
 */
import { stripeGet, stripePost } from './stripeHttp';
import { nonEmptyStr } from '../../domain/shared/coerce';

const STRIPE = 'https://api.stripe.com/v1';
/** Pages fetched per list (100 rows each): the drawer shows history, not an export. */
const MAX_PAGES = 3;

/** One card charge, normalised. `paymentRef` is the payment intent when there is one, else the charge. */
export interface StripePaymentFacts {
  chargeId: string;
  paymentIntentId: string | null;
  paymentRef: string;
  customerId: string | null;
  amountCents: number;
  amountRefundedCents: number;
  currency: string;
  /** `succeeded` | `pending` | `failed`. */
  status: string;
  disputed: boolean;
  createdAt: string;
  description: string | null;
  invoiceId: string | null;
  metadata: Record<string, string>;
}

export interface StripeInvoiceFacts {
  id: string;
  number: string | null;
  status: string | null;
  amountDueCents: number;
  amountPaidCents: number;
  currency: string;
  createdAt: string;
  chargeId: string | null;
  billingReason: string | null;
  hostedInvoiceUrl: string | null;
}

export type StripeRefundReason = 'duplicate' | 'fraudulent' | 'requested_by_customer';

export interface StripeRefundInput {
  paymentRef: string;
  /** Omitted = the whole remaining amount. */
  amountCents?: number;
  reason: StripeRefundReason;
  metadata: Record<string, string>;
  idempotencyKey: string;
}

export interface StripeRefundResult {
  refundId: string;
  status: string;
  amountCents: number;
}

/** The narrow port the admin use cases depend on; {@link stripeTenantPayments} is its one implementation. */
export interface TenantPaymentsGateway {
  listCharges(customerId: string, window?: { start: Date; end: Date }): Promise<StripePaymentFacts[]>;
  listInvoices(customerId: string): Promise<StripeInvoiceFacts[]>;
  /** One payment by intent (`pi_…`) or charge (`ch_…`) id; null when Stripe has no such object. */
  retrievePayment(paymentRef: string): Promise<StripePaymentFacts | null>;
  refund(input: StripeRefundInput): Promise<StripeRefundResult>;
}

type Rec = Record<string, unknown>;
const rec = (value: unknown): Rec => (value && typeof value === 'object' ? (value as Rec) : {});
const num = (value: unknown): number => (typeof value === 'number' && Number.isFinite(value) ? value : 0);
const idOf = (value: unknown): string | null => nonEmptyStr(value) ?? nonEmptyStr(rec(value)['id']) ?? null;
const isoOf = (unixSeconds: unknown): string => new Date(num(unixSeconds) * 1000).toISOString();
const stringRecord = (value: unknown): Record<string, string> =>
  Object.fromEntries(Object.entries(rec(value)).filter((entry): entry is [string, string] => typeof entry[1] === 'string'));

export function toPaymentFacts(charge: Rec): StripePaymentFacts {
  const chargeId = nonEmptyStr(charge['id']) ?? '';
  const paymentIntentId = idOf(charge['payment_intent']);
  return {
    chargeId,
    paymentIntentId,
    paymentRef: paymentIntentId ?? chargeId,
    customerId: idOf(charge['customer']),
    amountCents: num(charge['amount']),
    amountRefundedCents: num(charge['amount_refunded']),
    currency: nonEmptyStr(charge['currency']) ?? 'usd',
    status: nonEmptyStr(charge['status']) ?? 'unknown',
    disputed: charge['disputed'] === true,
    createdAt: isoOf(charge['created']),
    description: nonEmptyStr(charge['description']) ?? null,
    invoiceId: idOf(charge['invoice']),
    metadata: stringRecord(charge['metadata']),
  };
}

function toInvoiceFacts(invoice: Rec): StripeInvoiceFacts {
  return {
    id: nonEmptyStr(invoice['id']) ?? '',
    number: nonEmptyStr(invoice['number']) ?? null,
    status: nonEmptyStr(invoice['status']) ?? null,
    amountDueCents: num(invoice['amount_due']),
    amountPaidCents: num(invoice['amount_paid']),
    currency: nonEmptyStr(invoice['currency']) ?? 'usd',
    createdAt: isoOf(invoice['created']),
    chargeId: idOf(invoice['charge']),
    billingReason: nonEmptyStr(invoice['billing_reason']) ?? null,
    hostedInvoiceUrl: nonEmptyStr(invoice['hosted_invoice_url']) ?? null,
  };
}

async function listAll(secretKey: string, path: string, params: URLSearchParams, failure: string): Promise<Rec[]> {
  const rows: Rec[] = [];
  params.set('limit', '100');
  for (let page = 0; page < MAX_PAGES; page += 1) {
    const body = await stripeGet<{ data?: Rec[]; has_more?: boolean }>(secretKey, `${STRIPE}/${path}?${params.toString()}`, failure);
    const data = body?.data ?? [];
    rows.push(...data);
    const last = nonEmptyStr(data[data.length - 1]?.['id']);
    if (!body?.has_more || !last) break;
    params.set('starting_after', last);
  }
  return rows;
}

export function stripeTenantPayments(secretKey: string): TenantPaymentsGateway {
  return {
    async listCharges(customerId, window) {
      const params = new URLSearchParams({ customer: customerId });
      if (window) {
        params.set('created[gte]', String(Math.floor(window.start.getTime() / 1000)));
        params.set('created[lt]', String(Math.floor(window.end.getTime() / 1000)));
      }
      return (await listAll(secretKey, 'charges', params, 'Stripe charge list failed')).map(toPaymentFacts);
    },

    async listInvoices(customerId) {
      const params = new URLSearchParams({ customer: customerId });
      return (await listAll(secretKey, 'invoices', params, 'Stripe invoice list failed')).map(toInvoiceFacts);
    },

    async retrievePayment(paymentRef) {
      if (paymentRef.startsWith('pi_')) {
        const intent = await stripeGet<Rec>(
          secretKey,
          `${STRIPE}/payment_intents/${encodeURIComponent(paymentRef)}?expand[]=latest_charge`,
          'Stripe payment_intent lookup failed',
        );
        const charge = rec(intent?.['latest_charge']);
        if (!intent || !nonEmptyStr(charge['id'])) return null;
        // The intent's metadata is what checkout stamped; the charge's own copy may be empty.
        return { ...toPaymentFacts(charge), metadata: { ...stringRecord(charge['metadata']), ...stringRecord(intent['metadata']) } };
      }
      if (!paymentRef.startsWith('ch_') && !paymentRef.startsWith('py_')) return null;
      const charge = await stripeGet<Rec>(secretKey, `${STRIPE}/charges/${encodeURIComponent(paymentRef)}`, 'Stripe charge lookup failed');
      return charge ? toPaymentFacts(charge) : null;
    },

    async refund(input) {
      const params = new URLSearchParams({ reason: input.reason });
      params.set(input.paymentRef.startsWith('pi_') ? 'payment_intent' : 'charge', input.paymentRef);
      if (input.amountCents !== undefined) params.set('amount', String(input.amountCents));
      for (const [key, value] of Object.entries(input.metadata)) params.set(`metadata[${key}]`, value);
      const body = await stripePost<Rec>(secretKey, `${STRIPE}/refunds`, params, 'Stripe refund failed', input.idempotencyKey);
      return { refundId: nonEmptyStr(body['id']) ?? '', status: nonEmptyStr(body['status']) ?? 'unknown', amountCents: num(body['amount']) };
    },
  };
}
