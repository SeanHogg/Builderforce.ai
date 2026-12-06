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
