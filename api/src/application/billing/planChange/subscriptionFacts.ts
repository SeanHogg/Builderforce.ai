/**
 * What the plan-change operations need from a Stripe subscription: when the current period ends,
 * which item carries the plan, and which price that item is on. One read (`stripeRequest`, the one
 * authenticated Stripe fetch) and one pure parser, so a recorded response is testable.
 */
import { stripeRequest } from '../../../infrastructure/payment/stripeHttp';

export interface SubscriptionFacts {
  /** ISO instant the current period ends (the renewal). */
  periodEnd: string;
  /** The subscription item that carries the plan. */
  itemId: string;
  /** The price that item is on now. */
  priceId: string | null;
}

interface StripeSubscriptionJson {
  current_period_end?: number;
  items?: { data?: Array<{ id?: string; current_period_end?: number; price?: { id?: string } }> };
}

/** Pure: the facts of a Stripe subscription JSON, or null when it has no item or no period end. */
export function parseSubscriptionFacts(json: StripeSubscriptionJson): SubscriptionFacts | null {
  const item = json.items?.data?.[0];
  // Newer API versions carry the period on the item, older ones on the subscription.
  const seconds = json.current_period_end ?? item?.current_period_end;
  if (!item?.id || typeof seconds !== 'number' || !Number.isFinite(seconds)) return null;
  return { periodEnd: new Date(seconds * 1000).toISOString(), itemId: item.id, priceId: item.price?.id ?? null };
}

/** Read a subscription's facts; null when Stripe does not have it or it carries no plan item. */
export async function fetchSubscriptionFacts(secretKey: string, subscriptionId: string): Promise<SubscriptionFacts | null> {
  const res = await stripeRequest(secretKey, `https://api.stripe.com/v1/subscriptions/${encodeURIComponent(subscriptionId)}`);
  if (!res.ok) return null;
  return parseSubscriptionFacts(await res.json() as StripeSubscriptionJson);
}
