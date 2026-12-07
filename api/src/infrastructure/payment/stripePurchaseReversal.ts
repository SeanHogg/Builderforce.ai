/**
 * Stripe → `purchase.reversed`: money went back to the buyer of a pay-once purchase.
 *
 * One concern, out of StripeProvider's webhook switch: recognising a refund (full OR
 * partial) or a LOST dispute, reading the purchase's signed metadata back off the payment
 * intent (the charge and dispute carry no session), and translating it into the provider-
 * neutral reversal event. A charge that is not ours (no `purchaseKind`) is acknowledged
 * and ignored — except a FULL refund of a plan subscription's invoice charge, which is
 * handed on as {@link PLAN_INVOICE_REVERSAL_KIND} (see `planCreditReversal.ts` for the rule).
 *
 * A refund carries its PROGRESS — the charge's amount and its DISTINCT refund objects (id →
 * own amount; read from the charge's embedded `refunds` list, or fetched when that list is
 * absent or truncated) — so a reverser keys each clawback on a refund id, never on the running
 * total, and concurrent or out-of-order events cannot over-reverse (`prepaidPackReversal.ts`).
 *
 * Disputes reverse on exactly ONE event, `charge.dispute.closed` with status `lost`:
 * `created` only opens a dispute the merchant may still win (so reversing there would
 * have to be un-done), and `funds_withdrawn` also fires for disputes later won back
 * (`funds_reinstated`). A won dispute therefore needs no restore at all.
 */
import type { WebhookEvent } from './PaymentProvider';
import { WebhookUpstreamError } from './PaymentProvider';
import type { RefundProgress, RefundSlice } from '@builderforce/spend-contract';
import { stripeGet } from './stripeHttp';
import { signedTenantField } from './signedTenantId';

/** The reverser kind of a fully refunded plan-subscription invoice (no `purchaseKind` of its own). */
export const PLAN_INVOICE_REVERSAL_KIND = 'plan_invoice';

/** The parsed webhook envelope, as StripeProvider.parseWebhook reads it. */
interface StripeWebhookEnvelope {
  type: string;
  data: { object: Record<string, unknown> };
}

/**
 * The `purchase.reversed` event for a refund / lost dispute on one of our pay-once
 * purchases (or a fully refunded plan invoice), or null when the event is not a
 * reversal of ours (nothing refunded, dispute not lost, no payment intent, foreign charge).
 * Throws {@link WebhookUpstreamError} when the intent lookup fails, so Stripe redelivers.
 */
export async function stripePurchaseReversal(
  event: StripeWebhookEnvelope,
  secretKey: string,
): Promise<WebhookEvent | null> {
  const obj = event.data.object;
  const refund = event.type === 'charge.refunded' ? await refundProgressOf(obj, secretKey) : undefined;
  if (event.type === 'charge.refunded' && !refund) return null; // nothing went back (or no refund to key on)
  if (event.type === 'charge.dispute.closed' && obj['status'] !== 'lost') return null;
  const intentId = obj['payment_intent'];
  if (typeof intentId !== 'string' || !intentId) return null;
  const intent = await fetchPaymentIntent(secretKey, intentId);
  if (!intent) return null;
  const customer = typeof obj['customer'] === 'string' ? obj['customer'] : '';
  const base = { type: 'purchase.reversed' as const, paymentRef: intentId, externalCustomerId: customer, externalSubscriptionId: '', raw: event };
  const progress = refund && refund !== FULL ? { refundProgress: refund } : {};
  const full = refund === FULL || (refund !== undefined && refund.full);
  const kind = intent.metadata['purchaseKind'];
  if (kind) {
    return { ...base, ...progress, purchaseKind: kind, metadata: intent.metadata, ...signedTenantField(intent.metadata, 'buyerTenantId', 'tenantId') };
  }
  // A plan invoice: only a FULL refund revokes anything (a partial one is goodwill on a period already served).
  const invoiceId = typeof obj['invoice'] === 'string' ? obj['invoice'] : intent.invoiceId;
  if (!invoiceId || !customer || event.type !== 'charge.refunded' || !full) return null;
  return { ...base, purchaseKind: PLAN_INVOICE_REVERSAL_KIND, metadata: { invoiceId, customerId: customer } };
}

const FULL = 'full' as const;

/**
 * How much of a refunded charge has gone back: the charge's distinct refunds (`full` when all of
 * it went back); {@link FULL} when a fully refunded charge names no refunds we can read (as a
 * bare `refunded: true` always did); undefined when nothing was refunded, or a partial refund
 * names no refund to key on.
 */
async function refundProgressOf(charge: Record<string, unknown>, secretKey: string): Promise<typeof FULL | RefundProgress | undefined> {
  const chargeCents = typeof charge['amount'] === 'number' ? charge['amount'] : 0;
  const refundedCents = typeof charge['amount_refunded'] === 'number' ? charge['amount_refunded'] : 0;
  const full = charge['refunded'] === true || (chargeCents > 0 && refundedCents >= chargeCents);
  if (!full && !(refundedCents > 0 && chargeCents > 0)) return undefined;
  const refunds = await refundsOf(charge, secretKey);
  if (refunds.length === 0 || !(chargeCents > 0)) return full ? FULL : undefined;
  return { chargeCents, refunds, full };
}

type StripeRefundList = { data?: Array<Record<string, unknown>>; has_more?: boolean };

/** A refund that moved (or is moving) money back; a failed or canceled one took nothing. */
const sliceOf = (refund: Record<string, unknown>): RefundSlice | null =>
  typeof refund['id'] === 'string' && typeof refund['amount'] === 'number' && refund['status'] !== 'failed' && refund['status'] !== 'canceled'
    ? { id: refund['id'], cents: refund['amount'] }
    : null;

/**
 * The charge's refund objects: the embedded list when it is complete, otherwise every page of
 * `GET /v1/refunds?charge=` (the list is absent on newer API versions and truncated past 10).
 */
async function refundsOf(charge: Record<string, unknown>, secretKey: string): Promise<RefundSlice[]> {
  const embedded = charge['refunds'] as StripeRefundList | undefined;
  const chargeId = charge['id'];
  let refunds = embedded?.data ?? [];
  if ((!embedded?.data || embedded.has_more) && typeof chargeId === 'string') {
    refunds = [];
    for (let page: StripeRefundList | null = null; !page || page.has_more;) {
      const after = refunds.length > 0 ? `&starting_after=${encodeURIComponent(String(refunds[refunds.length - 1]!['id']))}` : '';
      page = await webhookGet<StripeRefundList>(secretKey, `refunds?charge=${encodeURIComponent(chargeId)}&limit=100${after}`, 'Stripe refund list failed');
      if (!page?.data?.length) break;
      refunds.push(...page.data);
    }
  }
  return refunds.map(sliceOf).filter((slice): slice is RefundSlice => slice !== null);
}

/** The signed metadata (and pre-2025 invoice link) of a payment intent, or null when Stripe has no such intent (not ours). */
async function fetchPaymentIntent(secretKey: string, intentId: string): Promise<{ metadata: Record<string, string>; invoiceId: string | null } | null> {
  const body = await webhookGet<{ metadata?: Record<string, string>; invoice?: unknown }>(
    secretKey, `payment_intents/${encodeURIComponent(intentId)}`, 'Stripe payment_intent lookup failed');
  return body && { metadata: body.metadata ?? {}, invoiceId: typeof body.invoice === 'string' ? body.invoice : null };
}

/**
 * A Stripe GET on the webhook path: null on 404; any other failure (network included) THROWS
 * {@link WebhookUpstreamError} — a distinct type, so the route answers 500, not "Invalid signature" —
 * and Stripe redelivers: a reversal swallowed here would leave a refunded purchase usable.
 */
async function webhookGet<T>(secretKey: string, path: string, failure: string): Promise<T | null> {
  try {
    return await stripeGet<T>(secretKey, `https://api.stripe.com/v1/${path}`, failure);
  } catch (cause) {
    throw new WebhookUpstreamError(failure, { cause });
  }
}
