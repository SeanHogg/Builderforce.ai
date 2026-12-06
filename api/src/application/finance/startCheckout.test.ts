import { describe, expect, it, vi } from 'vitest';
import type { Env } from '../../env';
import { checkoutIdempotencyKey, startCheckout } from './startCheckout';

const provider = { createOneTimeCheckoutSession: vi.fn() };

vi.mock('../../infrastructure/payment', () => ({
  buildPaymentProvider: () => provider,
}));

class Refusal extends Error {}

const withKey = { STRIPE_SECRET_KEY: 'sk_test_x' } as unknown as Env;
const withoutKey = {} as unknown as Env;

describe('checkoutIdempotencyKey', () => {
  it('returns the key as-is unless daily', () => {
    expect(checkoutIdempotencyKey('k:1')).toBe('k:1');
    expect(checkoutIdempotencyKey('k:1', false)).toBe('k:1');
  });

  it('appends the UTC day when daily', () => {
    const now = new Date('2026-04-11T23:59:59Z');
    expect(checkoutIdempotencyKey('k:1', true, now)).toBe('k:1:2026-04-11');
  });

  it('a double-click inside a day replays the key; the next day gets a fresh one', () => {
    const a = checkoutIdempotencyKey('k', true, new Date('2026-04-11T01:00:00Z'));
    expect(checkoutIdempotencyKey('k', true, new Date('2026-04-11T22:00:00Z'))).toBe(a);
    expect(checkoutIdempotencyKey('k', true, new Date('2026-04-12T01:00:00Z'))).not.toBe(a);
  });
});

describe('startCheckout', () => {
  it('opens the session with the provider and the finished key', async () => {
    const open = vi.fn(async (_p: unknown, key: string) => ({ key }));
    const out = await startCheckout(withKey, {
      notConfigured: () => new Refusal('off'),
      key: 'comms:1:p',
      daily: true,
      now: new Date('2026-01-02T00:00:00Z'),
      open,
    });
    expect(out).toEqual({ key: 'comms:1:p:2026-01-02' });
    expect(open).toHaveBeenCalledWith(provider, 'comms:1:p:2026-01-02');
  });

  it('regression: checkout without a secret key refuses through startCheckout, never opening a session', async () => {
    const open = vi.fn();
    await expect(startCheckout(withoutKey, {
      notConfigured: () => new Refusal('Payments are not configured'),
      key: 'k',
      open,
    })).rejects.toBeInstanceOf(Refusal);
    expect(open).not.toHaveBeenCalled();
  });

  it('regression: an empty secret key is treated as not configured', async () => {
    const open = vi.fn();
    await expect(startCheckout({ STRIPE_SECRET_KEY: '' } as unknown as Env, {
      notConfigured: () => new Refusal('off'),
      key: 'k',
      open,
    })).rejects.toThrow('off');
    expect(open).not.toHaveBeenCalled();
  });
});
