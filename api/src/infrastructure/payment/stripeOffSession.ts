/**
 * Stripe, OFF-SESSION: charging a card the buyer saved at a top-up checkout, with nobody present.
 *
 * Two calls, both through the one Stripe seam (`stripeHttp.stripeRequest` — the raw form of
 * `stripePost`, because a decline's 402 MEANS something here and `stripePost` throws it): read which customer and payment method
 * a finished payment used ({@link fetchSavedCard}), and charge that pair ({@link chargeSavedCard}).
 * The charge is keyed — a retried attempt returns the SAME PaymentIntent instead of a second charge
 * — and it distinguishes a DECLINE (the card cannot pay: answer `declined`, the caller switches
 * auto-reload off) from any other failure (Stripe down, bad request: thrown, the caller retries on
 * the next debit and nothing is switched off).
 */
import { stripeRequest } from './stripeHttp';

const STRIPE = 'https://api.stripe.com/v1';

export interface SavedCard {
  customerId: string;
  paymentMethodId: string;
}

/** The card a payment intent was paid with, or null when it kept no reusable one. */
export async function fetchSavedCard(secretKey: string, paymentIntentId: string): Promise<SavedCard | null> {
  const res = await stripeRequest(secretKey, `${STRIPE}/payment_intents/${encodeURIComponent(paymentIntentId)}`);
  if (!res.ok) throw new Error(`Stripe payment_intent lookup failed: ${res.status}`);
  const body = await res.json() as { customer?: string | null; payment_method?: string | null };
  return body.customer && body.payment_method ? { customerId: body.customer, paymentMethodId: body.payment_method } : null;
}

export type OffSessionCharge =
  | { status: 'succeeded'; paymentIntentId: string }
  | { status: 'declined'; reason: string };

export interface OffSessionChargeInput {
  card: SavedCard;
  amountCents: number;
  currency: string;
  description: string;
  metadata: Record<string, string>;
  /** Same key = same PaymentIntent, so a retried reload cannot charge twice. */
  idempotencyKey: string;
}

export async function chargeSavedCard(secretKey: string, input: OffSessionChargeInput): Promise<OffSessionCharge> {
  const params = new URLSearchParams({
    amount: String(input.amountCents),
    currency: input.currency.toLowerCase(),
    customer: input.card.customerId,
    payment_method: input.card.paymentMethodId,
    off_session: 'true',
    confirm: 'true',
    description: input.description,
  });
  for (const [key, value] of Object.entries(input.metadata)) params.set(`metadata[${key}]`, value);

  const res = await stripeRequest(secretKey, `${STRIPE}/payment_intents`, {
    method: 'POST', params, idempotencyKey: input.idempotencyKey,
  });
  const body = await res.json() as { id?: string; status?: string; error?: { message?: string; code?: string; payment_intent?: { id?: string } } };
  // Stripe answers a refused off-session charge with 402 and a `card_error`.
  if (res.status === 402) return { status: 'declined', reason: body.error?.code ?? body.error?.message ?? 'card_declined' };
  if (!res.ok) throw new Error(`Stripe off-session charge failed: ${body.error?.message ?? res.status}`);
  if (body.status === 'succeeded' && body.id) return { status: 'succeeded', paymentIntentId: body.id };
  // `requires_action` / `requires_payment_method`: the card needs the owner (3-D Secure) — treat as a decline.
  return { status: 'declined', reason: body.status ?? 'requires_action' };
}
