import type { CheckoutSessionOpts, InvoiceItemOpts } from './PaymentProvider';
import { stripePost, stripeRequest } from './stripeHttp';

/** The repeating-percent coupon a checkout discount maps onto (created once, then reused by id). */
export async function ensureDiscountCoupon(secretKey: string, discount: NonNullable<CheckoutSessionOpts['discount']>): Promise<string> {
  const couponId = `bf_${discount.id.replace(/-/g, '')}_${discount.percentOff}_${discount.durationYears * 12}`;
  const params = new URLSearchParams({
    id: couponId,
    name: `${discount.code} — ${discount.percentOff}% off`,
    percent_off: String(discount.percentOff),
    duration: 'repeating',
    duration_in_months: String(discount.durationYears * 12),
    'metadata[discountCodeId]': discount.id,
  });
  const res = await stripeRequest(secretKey, 'https://api.stripe.com/v1/coupons', {
    method: 'POST',
    params,
    idempotencyKey: `builderforce-discount-${couponId}`,
  });
  if (!res.ok) {
    const err = await res.json() as { error?: { code?: string; message?: string } };
    if (err.error?.code !== 'resource_already_exists') {
      throw new Error(`Stripe coupon error: ${err.error?.message ?? res.status}`);
    }
  }
  return couponId;
}

/**
 * A pending line on the customer's next invoice.
 *
 * Deliberately does NOT create or finalise an invoice. Stripe sweeps pending
 * items onto the next invoice the customer's subscription generates, which is
 * precisely the behaviour PRD 24 §5.4 asks for — the customer gets one bill,
 * with the extension's usage on it, and no second payment moment.
 *
 * The idempotency key is passed to Stripe rather than merely being remembered
 * here, so a retried sweep is refused at the processor even if this Worker has
 * no memory of the first attempt.
 */
export async function addInvoiceItem(secretKey: string, opts: InvoiceItemOpts): Promise<{ itemId: string } | null> {
  // Returns null rather than throwing: the caller is a billing sweep, and a
  // deployment with no Stripe key must still be able to CLOSE a period and
  // record what was owed. Throwing here would stop the meter as well as the bill.
  if (!secretKey) return null;
  if (!Number.isInteger(opts.amountCents) || opts.amountCents <= 0) return null;

  const params = new URLSearchParams({
    customer: opts.externalCustomerId,
    amount: String(opts.amountCents),
    currency: opts.currency.trim().toLowerCase(),
    description: opts.description.slice(0, 500),
  });
  for (const [key, value] of Object.entries(opts.metadata)) {
    params.set(`metadata[${key}]`, value);
  }

  const item = await stripePost<{ id: string }>(
    secretKey, 'https://api.stripe.com/v1/invoiceitems', params, 'Stripe invoice item error', opts.idempotencyKey,
  );
  return { itemId: item.id };
}
