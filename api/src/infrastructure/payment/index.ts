/**
 * Payment provider wiring.
 *
 * Stripe is the ONLY payment processor — there is deliberately no provider switch.
 * The old "manual" fallback activated subscriptions without charging anything, so an
 * unconfigured deploy silently handed paid plans to anyone who typed a card brand into
 * a form. A loud failure is strictly better than that.
 *
 * Required Worker secrets (`wrangler secret put`):
 *   STRIPE_SECRET_KEY           — sk_live_… / sk_test_…
 *   STRIPE_WEBHOOK_SECRET       — whsec_… (from the Stripe dashboard webhook config)
 * Optional reusable Price IDs (published inline pricing is the fallback):
 *   STRIPE_PRICE_PRO_MONTHLY    — price_…  (Pro, monthly)
 *   STRIPE_PRICE_PRO_YEARLY     — price_…  (Pro, yearly)
 *   STRIPE_PRICE_TEAMS_MONTHLY  — price_…  (Teams, per seat, monthly)
 *   STRIPE_PRICE_TEAMS_YEARLY   — price_…  (Teams, per seat, yearly)
 *
 * Config is validated LAZILY, not here. This factory runs during Worker boot on every
 * request, so throwing on a missing secret would take the whole API down rather than
 * just billing. Instead {@link StripeProvider} throws {@link PaymentNotConfiguredError}
 * at the point of use, which the routes surface as a 503.
 */

import type { Env } from '../../env';
import type { PaymentProvider } from './PaymentProvider';
import { StripeProvider } from './StripeProvider';

export { StripeProvider };
export { PaymentNotConfiguredError } from './PaymentProvider';
export type {
  PaymentProvider,
  CheckoutSessionOpts,
  CheckoutSessionResult,
  CardValidationSessionOpts,
  CardValidationSessionResult,
  RetrievedCheckoutSession,
  InvoiceItemOpts,
  WebhookEvent,
} from './PaymentProvider';

import { stripeTaxEnabled } from './stripeTax';

/** The Stripe price ids this deployment sells, from the environment (the ONE reader of `STRIPE_PRICE_*`). */
export function stripePriceIds(env: Env) {
  return {
    priceProMonthly: env.STRIPE_PRICE_PRO_MONTHLY ?? env.STRIPE_PRICE_MONTHLY ?? '',
    priceProYearly: env.STRIPE_PRICE_PRO_YEARLY ?? env.STRIPE_PRICE_YEARLY ?? '',
    priceTeamsMonthly: env.STRIPE_PRICE_TEAMS_MONTHLY ?? '',
    priceTeamsYearly: env.STRIPE_PRICE_TEAMS_YEARLY ?? '',
  };
}

export function buildPaymentProvider(env: Env): PaymentProvider {
  return new StripeProvider({
    secretKey: env.STRIPE_SECRET_KEY ?? '',
    webhookSecret: env.STRIPE_WEBHOOK_SECRET ?? '',
    taxEnabled: stripeTaxEnabled(env),
    ...stripePriceIds(env),
  });
}
