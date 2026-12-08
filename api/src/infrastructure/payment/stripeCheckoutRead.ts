import type { RetrievedCheckoutSession } from './PaymentProvider';
import { stripeRequest } from './stripeHttp';

/**
 * Read a checkout session back from Stripe.
 *
 * This is the ONLY thing that may authorise a paid grant. A `session_id` in a
 * redirect URL is a string the buyer's browser handed us and can be edited in
 * the address bar; `payment_status` from Stripe is not.
 */
export async function retrieveCheckoutSession(secretKey: string, sessionId: string): Promise<RetrievedCheckoutSession | null> {
  const res = await stripeRequest(secretKey, `https://api.stripe.com/v1/checkout/sessions/${encodeURIComponent(sessionId)}`);
  if (!res.ok) return null;
  const session = await res.json() as {
    id: string;
    payment_status?: string;
    amount_total?: number;
    total_details?: { amount_tax?: number } | null;
    currency?: string;
    payment_intent?: string | { id?: string } | null;
    subscription?: string | { id?: string } | null;
    customer_details?: { email?: string | null } | null;
    metadata?: Record<string, string> | null;
  };
  const intent = session.payment_intent;
  // A `mode=subscription` session carries no payment intent — it carries a
  // subscription. Reading only the intent is why a recurring purchase looked
  // unpaid to a caller that had just been told the money moved.
  const subscription = session.subscription;
  return {
    id: session.id,
    paymentStatus: session.payment_status ?? 'unpaid',
    // EXCLUDING tax: settlement compares and credits the price, never the tax Stripe added.
    amountTotalCents: (session.amount_total ?? 0) - (session.total_details?.amount_tax ?? 0),
    currency: (session.currency ?? 'usd').toUpperCase(),
    paymentIntentId: typeof intent === 'string' ? intent : intent?.id ?? null,
    subscriptionId: typeof subscription === 'string' ? subscription : subscription?.id ?? null,
    customerEmail: session.customer_details?.email ?? null,
    metadata: session.metadata ?? {},
  };
}
