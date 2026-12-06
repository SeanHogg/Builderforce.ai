/**
 * The ONE door every hosted-checkout START goes through.
 *
 * Ten flows (marketplace listings, skills, agents, voices, knowledge, extension plans,
 * site subscriptions, comms and Spawn top-ups, the Spawn membership) each opened their
 * checkout with the same two hand-written lines around the provider call: a
 * `!env.STRIPE_SECRET_KEY` guard and an `Idempotency-Key` with a UTC-day suffix. Those
 * are the lines that decide whether a double-click opens two sessions, and whether a
 * deployment with no payment key refuses before it takes an order it cannot settle, so
 * they live once, here.
 *
 * What stays with the caller: the refusal TYPE and wording (each domain's routes already
 * map their own error class to a status — the split `verifiedCheckout.ts` draws), and
 * everything about WHAT is sold. `open` receives the provider and the finished key.
 */
import type { Env } from '../../env';
import { buildPaymentProvider } from '../../infrastructure/payment';
import type { PaymentProvider } from '../../infrastructure/payment';

export interface StartCheckoutInput<R> {
  /** The caller's own refusal for a deployment with no payment key. */
  notConfigured: () => Error;
  /** The flow's idempotency key WITHOUT any day suffix: scope plus whatever makes two requests the same one. */
  key: string;
  /**
   * Append the UTC day: the same buyer asking again TOMORROW gets a fresh session, while a
   * double-click today replays the first. Leave false when the key already names the exact
   * thing bought and a replay is always right.
   */
  daily?: boolean;
  /** Clock seam for the day suffix. */
  now?: Date;
  /** Open the session. Called only once payments are configured. */
  open: (provider: PaymentProvider, idempotencyKey: string) => Promise<R>;
}

/** `<key>` or `<key>:<YYYY-MM-DD>` (UTC). */
export function checkoutIdempotencyKey(key: string, daily = false, now: Date = new Date()): string {
  return daily ? `${key}:${now.toISOString().slice(0, 10)}` : key;
}

/** Refuse when payments are off, otherwise open the session with its idempotency key. */
export async function startCheckout<R>(env: Env, input: StartCheckoutInput<R>): Promise<R> {
  if (!env.STRIPE_SECRET_KEY) throw input.notConfigured();
  return input.open(buildPaymentProvider(env), checkoutIdempotencyKey(input.key, input.daily, input.now));
}
