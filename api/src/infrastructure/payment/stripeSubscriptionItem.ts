/**
 * THE read of a Stripe subscription's billed item: which item it is, the price it is on, and what
 * that price charges. Pure. Both the plan-change operations (`subscriptionFacts`, which also reads
 * the period end) and the webhook parser (`StripeProvider`, which records an add-on's monthly
 * amount) read the item here, so the amount a webhook stores is the one Stripe actually bills, not
 * the amount the checkout was opened at (a price migration moves the first, never the second).
 */

export interface StripePriceJson {
  id?: string;
  unit_amount?: number | null;
  currency?: string;
  product?: string | { id?: string };
  recurring?: { interval?: string } | null;
}

export interface StripeSubscriptionItemJson {
  id?: string;
  current_period_end?: number;
  price?: StripePriceJson;
}

export interface StripeSubscriptionJson {
  current_period_end?: number;
  items?: { data?: StripeSubscriptionItemJson[] };
}

export interface SubscriptionItemPrice {
  /** The subscription item that carries the billed product. */
  itemId: string;
  /** The price that item is on now. */
  priceId: string | null;
  /**
   * What that price charges per unit, in minor units, with its currency, interval and product.
   * Absent when Stripe did not return them.
   */
  unitAmountCents?: number;
  currency?: string;
  interval?: string;
  productId?: string;
}

/** The subscription's first (billed) item, or null when it has none. */
export function subscriptionItemOf(json: StripeSubscriptionJson): StripeSubscriptionItemJson | null {
  const item = json.items?.data?.[0];
  return item?.id ? item : null;
}

/** The billed item's price facts, or null when the subscription carries no item. */
export function subscriptionItemPrice(json: StripeSubscriptionJson): SubscriptionItemPrice | null {
  const item = subscriptionItemOf(json);
  if (!item?.id) return null;
  const price = item.price;
  const product = typeof price?.product === 'string' ? price.product : price?.product?.id;
  return {
    itemId: item.id,
    priceId: price?.id ?? null,
    unitAmountCents: typeof price?.unit_amount === 'number' ? price.unit_amount : undefined,
    currency: price?.currency,
    interval: price?.recurring?.interval,
    productId: product,
  };
}

/**
 * `{ monthlyCents }` from the billed item's actual unit amount, for spreading into an add-on's
 * webhook event; `{}` when the payload carries no amount (the consumer then falls back to the
 * checkout's signed metadata).
 */
export function billedMonthlyCentsField(json: StripeSubscriptionJson): { monthlyCents?: number } {
  const cents = subscriptionItemPrice(json)?.unitAmountCents;
  return cents !== undefined && Number.isFinite(cents) ? { monthlyCents: cents } : {};
}
