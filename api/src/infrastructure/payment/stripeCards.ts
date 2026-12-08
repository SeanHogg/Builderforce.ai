/** Stripe card handling: the $0 card-validation session and removing stored cards. */

import type { CardValidationSessionOpts, CardValidationSessionResult } from './PaymentProvider';
import { derivedIdempotencyKey, stripeGet, stripePost, stripeRequest } from './stripeHttp';

export async function createCardValidationSession(secretKey: string, opts: CardValidationSessionOpts): Promise<CardValidationSessionResult> {
  // Stripe Checkout in `setup` mode collects + validates a card (a $0 SetupIntent)
  // without charging — the exact "validate a card on file" flow. On completion Stripe
  // fires `checkout.session.completed` with `mode: 'setup'`, which parseWebhook maps
  // to a `card.validated` event.
  const params = new URLSearchParams({
    mode: 'setup',
    // Metered OpenRouter billing needs an actual billing profile, not merely a
    // usable PAN. Stripe Checkout stores the entered name/address on the
    // PaymentMethod and Customer; no subscription is created and no charge is made.
    billing_address_collection: 'required',
    success_url: opts.successUrl,
    cancel_url: opts.cancelUrl,
    'metadata[tenantId]': String(opts.tenantId),
    'metadata[purpose]': 'card_validation',
    'setup_intent_data[metadata][tenantId]': String(opts.tenantId),
  });
  if (opts.externalCustomerId) {
    params.set('customer', opts.externalCustomerId);
    params.set('customer_update[address]', 'auto');
    params.set('customer_update[name]', 'auto');
  } else {
    params.set('customer_email', opts.billingEmail);
    params.set('customer_creation', 'always');
  }

  // Business id = tenant (+ customer, in the params); the hour bucket keeps a returning
  // user from being handed a session Stripe minted a day ago. A retry/double-click
  // inside the hour is refused at the processor and returns the SAME session.
  const session = await stripePost<{ id: string; url: string; customer: string | null }>(
    secretKey,
    'https://api.stripe.com/v1/checkout/sessions',
    params,
    'Stripe card-validation error',
    await derivedIdempotencyKey(`card-validation-${opts.tenantId}`, params.toString(), { hourly: true }),
  );
  return {
    sessionId: session.id,
    checkoutUrl: session.url,
    externalCustomerId: session.customer ?? opts.externalCustomerId ?? null,
  };
}

/**
 * Detach a stored card.
 *
 * A known `paymentMethodId` is one call and touches exactly that card. Without
 * one (rows validated before migration 0346) we fall back to listing the
 * customer's cards and detaching each — correct for those tenants because they
 * predate multi-card support and hold exactly one.
 *
 * A missing/unknown customer or an empty list is a normal "nothing to do" (0),
 * not an error: the caller's goal is "Stripe no longer holds their card", which
 * is already true in that case.
 */
export async function detachCards(
  secretKey: string,
  opts: { paymentMethodId?: string | null; externalCustomerId?: string | null },
): Promise<number> {
  if (opts.paymentMethodId) return detachOne(secretKey, opts.paymentMethodId);
  if (!opts.externalCustomerId) return 0;

  const list = await stripeGet<{ data?: Array<{ id: string }> }>(
    secretKey,
    `https://api.stripe.com/v1/payment_methods?customer=${encodeURIComponent(opts.externalCustomerId)}&type=card&limit=100`,
    'Stripe payment-method list error',
  );
  // A deleted/unknown customer (null = 404) has nothing attached — treat as already-clean
  // rather than failing a removal the user asked for.
  if (!list) return 0;
  const { data = [] } = list;

  let detached = 0;
  for (const pm of data) detached += await detachOne(secretKey, pm.id);
  return detached;
}

/** Detach one payment method. Returns 1 if WE detached it, 0 if it was already
 *  gone (Stripe 400s on a re-detach — the desired end state either way). */
async function detachOne(secretKey: string, paymentMethodId: string): Promise<number> {
  const res = await stripeRequest(
    secretKey,
    `https://api.stripe.com/v1/payment_methods/${encodeURIComponent(paymentMethodId)}/detach`,
    { method: 'POST', idempotencyKey: `builderforce-detach-${paymentMethodId}` },
  );
  if (res.ok) return 1;
  if (res.status === 400 || res.status === 404) return 0;
  const err = await res.json() as { error?: { message?: string } };
  throw new Error(`Stripe detach error: ${err?.error?.message ?? res.status}`);
}
