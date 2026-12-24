import { describe, expect, it } from 'vitest';
import { creditPolicy, creditRoutingFlags, guestCreditPolicy } from './creditPolicy';

describe('creditRoutingFlags', () => {
  it('closes Auto and the paid overflow when paid models are not allowed', () => {
    expect(creditRoutingFlags({ paidModelsAllowed: false })).toEqual({ autoOnly: true, disablePaidOverflow: true });
  });

  it('opens both when paid models are allowed', () => {
    expect(creditRoutingFlags({ paidModelsAllowed: true })).toEqual({ autoOnly: false, disablePaidOverflow: false });
  });

  it('is exactly the flags creditPolicy carries, for every plan/balance', () => {
    for (const input of [
      { plan: 'free' as const, balance: 0, unmetered: false },
      { plan: 'free' as const, balance: 50, unmetered: false },
      { plan: 'pro' as const, balance: 0, unmetered: false },
      { plan: 'pro' as const, balance: 5, unmetered: false },
      { plan: 'teams' as const, balance: 0, unmetered: true },
    ]) {
      const policy = creditPolicy(input);
      expect(creditRoutingFlags(policy)).toEqual({ autoOnly: policy.autoOnly, disablePaidOverflow: policy.disablePaidOverflow });
    }
  });
});

describe('guestCreditPolicy', () => {
  it('regression: an anonymous guest is Free with an empty wallet — never paid-allowed', () => {
    expect(guestCreditPolicy()).toEqual({
      plan: 'free', balance: 0, unmetered: false, paidModelsAllowed: false, autoOnly: true, disablePaidOverflow: true,
    });
  });
});
