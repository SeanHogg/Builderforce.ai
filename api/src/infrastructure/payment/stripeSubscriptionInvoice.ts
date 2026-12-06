/**
 * Stripe `invoice.paid` for a PLAN subscription -> the normalised `subscription.invoice_paid` event.
 *
 * This is the trigger of the monthly AI-credit allowance: one paid invoice = one billing period
 * = one grant. It is NOT the tenant-invoice flow (that arrives as a checkout session and keeps
 * the `invoice.paid` name), and it is NOT any self-named flow's subscription (Spawn, a site, an
 * extension plan, Business Phone) — those carry a `purchaseKind` and never move the plan.
 */
import type { WebhookEvent } from './PaymentProvider';

const SUBSCRIPTION_REASONS = new Set(['subscription_create', 'subscription_cycle', 'subscription_update']);

type Rec = Record<string, unknown>;
const rec = (v: unknown): Rec => (v && typeof v === 'object' ? (v as Rec) : {});

const isoOf = (unixSeconds: unknown): string | null =>
  typeof unixSeconds === 'number' && Number.isFinite(unixSeconds) && unixSeconds > 0
    ? new Date(unixSeconds * 1000).toISOString()
    : null;

/** Null when the invoice is not a plan subscription's paid period. */
export function stripeSubscriptionInvoicePaid(
  event: { type: string; data: { object: Rec } },
): WebhookEvent | null {
  const obj = event.data.object;
  const subscription = obj['subscription'];
  if (typeof subscription !== 'string' || !subscription) return null;
  if (!SUBSCRIPTION_REASONS.has(String(obj['billing_reason'] ?? ''))) return null;

  const line = rec(Array.isArray(rec(obj['lines'])['data']) ? (rec(obj['lines'])['data'] as unknown[])[0] : null);
  const subMeta = rec(rec(obj['subscription_details'])['metadata']);
  const lineMeta = rec(line['metadata']);
  if (subMeta['purchaseKind'] || lineMeta['purchaseKind']) return null;

  const period = rec(line['period']);
  const periodStart = isoOf(period['start']);
  const periodEnd = isoOf(period['end']);
  if (!periodStart || !periodEnd) return null;

  const quantity = typeof line['quantity'] === 'number' && Number.isInteger(line['quantity']) ? line['quantity'] : 1;
  return {
    type: 'subscription.invoice_paid',
    externalCustomerId: typeof obj['customer'] === 'string' ? obj['customer'] : '',
    externalSubscriptionId: subscription,
    seats: Math.max(1, quantity),
    periodStart,
    periodEnd,
    ...(typeof obj['id'] === 'string' ? { invoiceId: obj['id'] } : {}),
    raw: event,
  };
}
