/**
 * Connect: the tenant's OWN merchant account (FO-C4).
 *
 * Three calls and one checkout mode. Everything in the checkout flows settles to
 * Builderforce; everything here settles to the TENANT, with the tenant as merchant
 * of record.
 *
 * Deliberately DESTINATION charges rather than direct ones: the session is
 * created on the platform account with `transfer_data[destination]`, so
 * `retrieveCheckoutSession` and the single signed webhook endpoint keep working
 * unchanged. A direct charge would live on the connected account and need a second
 * webhook endpoint with a second secret and a second verification path — three more
 * things to get right for no behaviour the tenant can perceive.
 */

import type { ConnectedAccountStatus } from './PaymentProvider';
import { derivedIdempotencyKey, stripePost, stripeRequest } from './stripeHttp';

/** Create a connected account for a tenant. It can take no money until onboarding
 *  completes; `createConnectedAccountLink` is where that happens. */
export async function createConnectedAccount(
  secretKey: string,
  opts: { email?: string | null; country?: string | null; metadata: Record<string, string> },
): Promise<{ accountId: string }> {
  const params = new URLSearchParams({
    // `standard`: Stripe owns the dashboard for the connected account, which is
    // what makes the TENANT — not us — responsible for their own disputes,
    // refunds and tax reporting. An `express` account would put those on the
    // platform, which is a commitment this product has not made.
    type: 'standard',
    'capabilities[card_payments][requested]': 'true',
    'capabilities[transfers][requested]': 'true',
  });
  if (opts.email) params.set('email', opts.email);
  if (opts.country) params.set('country', opts.country.toUpperCase().slice(0, 2));
  for (const [key, value] of Object.entries(opts.metadata)) params.set(`metadata[${key}]`, value);

  // Keyed by the tenant (it is in `metadata`) + the account's own shape: a retried
  // onboarding start returns the account already created instead of a second one.
  const account = await stripePost<{ id: string }>(
    secretKey, 'https://api.stripe.com/v1/accounts', params, 'Stripe connect account error',
    await derivedIdempotencyKey('connect-account', params.toString()),
  );
  return { accountId: account.id };
}

/** A single-use onboarding URL. Short-lived by Stripe's design, which is why it is
 *  never stored: a persisted link is one that has expired by the time it is used. */
export async function createConnectedAccountLink(
  secretKey: string,
  opts: { accountId: string; returnUrl: string; refreshUrl: string },
): Promise<{ url: string }> {
  const params = new URLSearchParams({
    account: opts.accountId,
    return_url: opts.returnUrl,
    refresh_url: opts.refreshUrl,
    type: 'account_onboarding',
  });
  const link = await stripePost<{ url: string }>(
    secretKey, 'https://api.stripe.com/v1/account_links', params, 'Stripe account link error',
    await derivedIdempotencyKey(`account-link-${opts.accountId}`, params.toString(), { hourly: true }),
  );
  return { url: link.url };
}

/** What Stripe says about the account — the only thing that may authorise a link. */
export async function connectedAccountStatus(secretKey: string, accountId: string): Promise<ConnectedAccountStatus> {
  const res = await stripeRequest(secretKey, `https://api.stripe.com/v1/accounts/${encodeURIComponent(accountId)}`);
  if (!res.ok) {
    const err = await res.json() as { error?: { message?: string } };
    throw new Error(`Stripe connect account read error: ${err.error?.message ?? res.status}`);
  }
  const account = await res.json() as {
    id: string;
    charges_enabled?: boolean;
    payouts_enabled?: boolean;
    details_submitted?: boolean;
    country?: string | null;
    default_currency?: string | null;
    requirements?: { currently_due?: string[] | null; past_due?: string[] | null } | null;
  };
  // `currently_due` and `past_due` overlap; a set keeps the list honest rather than
  // showing the tenant the same outstanding document twice.
  const outstanding = new Set([
    ...(account.requirements?.currently_due ?? []),
    ...(account.requirements?.past_due ?? []),
  ]);
  return {
    accountId: account.id,
    chargesEnabled: account.charges_enabled === true,
    payoutsEnabled: account.payouts_enabled === true,
    detailsSubmitted: account.details_submitted === true,
    country: account.country ?? null,
    defaultCurrency: account.default_currency ? account.default_currency.toUpperCase() : null,
    requirements: [...outstanding],
  };
}
