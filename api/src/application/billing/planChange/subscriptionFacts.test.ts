import { describe, expect, it } from 'vitest';
import { parseSubscriptionFacts } from './subscriptionFacts';

describe('parseSubscriptionFacts', () => {
  it('reads the period end from the subscription (older API versions)', () => {
    expect(parseSubscriptionFacts({ current_period_end: 1_800_000_000, items: { data: [{ id: 'si_1', price: { id: 'price_a' } }] } }))
      .toEqual({ periodEnd: new Date(1_800_000_000_000).toISOString(), itemId: 'si_1', priceId: 'price_a' });
  });

  it('reads the period end from the item (newer API versions)', () => {
    expect(parseSubscriptionFacts({ items: { data: [{ id: 'si_2', current_period_end: 1_800_000_000 }] } }))
      .toEqual({ periodEnd: new Date(1_800_000_000_000).toISOString(), itemId: 'si_2', priceId: null });
  });

  it('is null without an item or a period end', () => {
    expect(parseSubscriptionFacts({ current_period_end: 1 })).toBeNull();
    expect(parseSubscriptionFacts({ items: { data: [{ id: 'si_3' }] } })).toBeNull();
  });
});

describe('parseSubscriptionFacts: inline-amount items', () => {
  it('reads the unit amount, currency, interval and product an inline price charges', () => {
    expect(parseSubscriptionFacts({
      current_period_end: 1_800_000_000,
      items: { data: [{ id: 'si_4', price: { id: 'price_inline', unit_amount: 4900, currency: 'usd', product: 'prod_1', recurring: { interval: 'month' } } }] },
    })).toMatchObject({ itemId: 'si_4', priceId: 'price_inline', unitAmountCents: 4900, currency: 'usd', interval: 'month', productId: 'prod_1' });
  });

  it('accepts an expanded product object', () => {
    expect(parseSubscriptionFacts({
      current_period_end: 1_800_000_000,
      items: { data: [{ id: 'si_5', price: { product: { id: 'prod_2' } } }] },
    })?.productId).toBe('prod_2');
  });
});
