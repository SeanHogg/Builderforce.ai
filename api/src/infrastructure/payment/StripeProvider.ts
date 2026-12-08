/**
 * StripeProvider — Stripe Checkout + Billing integration.
 *
 * The ONLY payment provider — see `./index.ts` for why there is no provider switch.
 *
 * SETUP:
 *   1. Set Worker secrets (`wrangler secret put`):
 *        STRIPE_SECRET_KEY           — sk_live_... or sk_test_...
 *        STRIPE_WEBHOOK_SECRET       — whsec_... (from Stripe dashboard webhook config)
 *   2. Configure Stripe webhook → https://api.builderforce.ai/api/webhooks/payment
 *      Events: checkout.session.completed, customer.subscription.updated,
 *              payment_method.detached,
 *              customer.subscription.deleted, invoice.payment_failed,
 *              setup_intent.setup_failed,
 *              invoice.paid   (REQUIRED: it triggers each billing period's AI-credit
 *                              allowance grant; without it no plan allowance is granted)
 *
 * OPTIONAL PRICE IDs — reusable Stripe Prices are preferred when set:
 *   Pro plan (flat rate):
 *        STRIPE_PRICE_PRO_MONTHLY    — price_...  (Pro, monthly)
 *        STRIPE_PRICE_PRO_YEARLY     — price_...  (Pro, yearly)
 *   Teams plan (per-seat):
 *        STRIPE_PRICE_TEAMS_MONTHLY  — price_...  (Teams, per seat, monthly)
 *        STRIPE_PRICE_TEAMS_YEARLY   — price_...  (Teams, per seat, yearly)
 * When an ID is absent, checkout uses inline recurring `price_data` resolved from
 * Builderforce's server-side published pricing contract.
 *
 * NOTE: Uses fetch-based Stripe client — compatible with Cloudflare Workers.
 */

import type {
  BusinessPhoneCheckoutOpts,
  ManagedAgentHostCheckoutOpts,
  ConnectedAccountStatus,
  InvoiceItemOpts,
  InvoicePaymentLinkOpts,
  MarketplaceListingCheckoutOpts,
  OneTimeCheckoutOpts,
  SubscriptionCheckoutOpts,
  PaymentProvider,
  CheckoutSessionOpts,
  CheckoutSessionResult,
  CardValidationSessionOpts,
  CardValidationSessionResult,
  RetrievedCheckoutSession,
  WebhookEvent,
} from './PaymentProvider';
import { PaymentNotConfiguredError } from './PaymentProvider';
import { checkoutSessionParams, type CheckoutLineItem, type HostedCheckoutDescriptor } from './stripeCheckoutSession';
import { createConnectedAccount, createConnectedAccountLink, connectedAccountStatus } from './stripeConnect';
import { createCardValidationSession, detachCards } from './stripeCards';
import { retrieveCheckoutSession } from './stripeCheckoutRead';
import { addInvoiceItem, ensureDiscountCoupon } from './stripeInvoicing';
import { stripeWebhookEvent, fetchStripeCard, type StripeEvent } from './stripeWebhookEvents';
import { verifyStripeSignature } from './stripeWebhookSignature';
import { derivedIdempotencyKey, stripePost as stripePostWith, stripeRequest } from './stripeHttp';
import { TenantPlan } from '../../domain/shared/types';

/** Stripe line quantity. Integer 1–99; anything else is 1. */
function billingQuantity(raw: unknown): number {
  const n = typeof raw === 'number' ? raw : Number.parseInt(String(raw ?? ''), 10);
  if (!Number.isInteger(n) || n < 1) return 1;
  return Math.min(n, 99);
}

interface StripeConfig {
  secretKey: string;
  webhookSecret: string;
  /** Pro plan flat-rate price IDs */
  priceProMonthly: string;
  priceProYearly: string;
  /** Teams plan per-seat price IDs */
  priceTeamsMonthly: string;
  priceTeamsYearly: string;
}

type StripeSession = { id: string; url: string; customer?: string | null };
type CheckoutReturn = Pick<HostedCheckoutDescriptor, 'successUrl' | 'cancelUrl'> & { billingEmail?: string | null };

function checkoutLink(session: StripeSession) {
  return { sessionId: session.id, checkoutUrl: session.url };
}

function subscriptionResult(session: StripeSession): CheckoutSessionResult {
  return { ...checkoutLink(session), externalCustomerId: session.customer ?? null, externalSubscriptionId: null };
}

export class StripeProvider implements PaymentProvider {
  constructor(private readonly config: StripeConfig) {}

  /**
   * Fail loudly when a secret is missing, at the point of USE. The factory cannot do
   * this: it runs during Worker boot, so throwing there would 500 every route rather
   * than only billing. Callers map this to a 503.
   */
  private requireConfigured(): void {
    if (!this.config.secretKey) throw new PaymentNotConfiguredError('STRIPE_SECRET_KEY');
  }

  private requireWebhookConfigured(): void {
    if (!this.config.webhookSecret) throw new PaymentNotConfiguredError('STRIPE_WEBHOOK_SECRET');
  }

  /**
   * Open a hosted checkout from a descriptor — the ONE way every flow in this
   * class reaches `POST /v1/checkout/sessions`. Each public method below is only
   * the description of its session; the encoding lives in `checkoutSessionParams`.
   */
  private async openCheckout(
    opts: CheckoutReturn,
    descriptor: Omit<HostedCheckoutDescriptor, 'successUrl' | 'cancelUrl' | 'customerEmail'>,
    failure: string,
  ): Promise<StripeSession> {
    this.requireConfigured();
    const params = checkoutSessionParams({
      ...descriptor,
      customerEmail: opts.billingEmail ?? null,
      successUrl: opts.successUrl,
      cancelUrl: opts.cancelUrl,
    });
    return this.stripePost<StripeSession>(
      'https://api.stripe.com/v1/checkout/sessions',
      params,
      failure,
      // A flow with no business id of its own still never goes out unkeyed.
      descriptor.idempotencyKey ?? await derivedIdempotencyKey('checkout', params.toString(), { hourly: true }),
    );
  }

  async createCheckoutSession(opts: CheckoutSessionOpts): Promise<CheckoutSessionResult> {
    this.requireConfigured();
    const isTeams = opts.targetPlan === TenantPlan.TEAMS;
    const seats = isTeams ? (opts.seats ?? 1) : 1;
    const targetPlan = opts.targetPlan ?? TenantPlan.PRO;

    const priceId = (isTeams
      ? (opts.billingCycle === 'yearly' ? this.config.priceTeamsYearly : this.config.priceTeamsMonthly)
      : (opts.billingCycle === 'yearly' ? this.config.priceProYearly : this.config.priceProMonthly)).trim();

    let line: CheckoutLineItem;
    if (priceId) {
      line = { quantity: seats, priceId };
    } else {
      const currency = opts.currency?.trim().toLowerCase();
      if (!currency || !Number.isInteger(opts.unitAmountCents) || (opts.unitAmountCents ?? 0) <= 0 || !opts.productName?.trim()) {
        throw new PaymentNotConfiguredError(
          isTeams
            ? (opts.billingCycle === 'yearly' ? 'STRIPE_PRICE_TEAMS_YEARLY or published Teams yearly pricing' : 'STRIPE_PRICE_TEAMS_MONTHLY or published Teams monthly pricing')
            : (opts.billingCycle === 'yearly' ? 'STRIPE_PRICE_PRO_YEARLY or published Pro yearly pricing' : 'STRIPE_PRICE_PRO_MONTHLY or published Pro monthly pricing'),
        );
      }
      line = {
        quantity: seats,
        currency,
        unitAmountCents: opts.unitAmountCents,
        interval: opts.billingCycle === 'yearly' ? 'year' : 'month',
        name: opts.productName.trim(),
      };
    }

    const metadata: Record<string, string> = {
      tenantId: String(opts.tenantId),
      billingCycle: opts.billingCycle,
      targetPlan,
      seats: String(seats),
    };
    const extraParams: Record<string, string> = {};
    if (opts.discount) {
      extraParams['discounts[0][coupon]'] = await ensureDiscountCoupon(this.config.secretKey, opts.discount);
      metadata.discountRedemptionId = opts.discount.redemptionId;
      metadata.discountCode = opts.discount.code;
    }
    if (opts.salesReferralId) metadata.salesReferralId = opts.salesReferralId;

    return this.openCheckout(opts, {
      mode: 'subscription',
      lineItems: [line],
      metadata,
      extraParams,
    }, 'Stripe checkout error').then(subscriptionResult);
  }

  async createBusinessPhoneCheckoutSession(opts: BusinessPhoneCheckoutOpts): Promise<CheckoutSessionResult> {
    return this.openCheckout(opts, {
      mode: 'subscription',
      // Activation is charged once (no interval); the service itself bills monthly.
      lineItems: [
        { quantity: 1, currency: opts.currency, unitAmountCents: opts.activationCents, name: 'BuilderForce Business Phone activation' },
        { quantity: 1, currency: opts.currency, unitAmountCents: opts.monthlyCents, interval: 'month', name: 'BuilderForce Business Phone' },
      ],
      metadata: {
        tenantId: String(opts.tenantId),
        purchaseKind: 'business_phone',
        cartId: opts.cartId,
        activationCents: String(opts.activationCents),
        monthlyCents: String(opts.monthlyCents),
      },
    }, 'Stripe business-phone checkout error').then(subscriptionResult);
  }

  async createManagedAgentHostCheckoutSession(opts: ManagedAgentHostCheckoutOpts): Promise<CheckoutSessionResult> {
    const quantity = billingQuantity(opts.quantity);
    return this.openCheckout(opts, {
      mode: 'subscription',
      lineItems: [{ quantity, currency: opts.currency, unitAmountCents: opts.monthlyCents, interval: 'month', name: 'BuilderForce Managed AgentHost' }],
      metadata: {
        tenantId: String(opts.tenantId),
        purchaseKind: 'managed_agent_host',
        cartId: opts.cartId,
        monthlyCents: String(opts.monthlyCents),
        quantity: String(quantity),
      },
    }, 'Stripe managed-agent-host checkout error').then(subscriptionResult);
  }

  /**
   * A ONE-OFF marketplace listing purchase, with quantity billing.
   *
   * Stamps `purchaseKind: marketplace_listing` so the webhook parser routes it
   * through the purchase registry rather than as a plan activation. Quantity is
   * the Stripe line quantity; unit amount stays the listing's price.
   */
  async createMarketplaceListingCheckoutSession(opts: MarketplaceListingCheckoutOpts): Promise<{ sessionId: string; checkoutUrl: string }> {
    const quantity = billingQuantity(opts.quantity);
    return this.createOneTimeCheckoutSession({
      amountCents: opts.amountCents,
      currency: opts.currency,
      productName: opts.productName,
      billingEmail: opts.billingEmail,
      successUrl: opts.successUrl,
      cancelUrl: opts.cancelUrl,
      quantity,
      metadata: {
        ...opts.metadata,
        purchaseKind: 'marketplace_listing',
        quantity: String(quantity),
      },
      idempotencyKey: opts.idempotencyKey,
    });
  }

  /**
   * A ONE-OFF payment — the marketplace's shape, not a subscription.
   *
   * A creation someone bought once is `mode: 'payment'`, and the difference is not
   * cosmetic: a subscription session produces no `payment_status` to verify against
   * and would bill the buyer again next month for a thing they already own.
   *
   * Everything the grant needs is stamped into `metadata`, because the redirect
   * back to our site proves nothing on its own. `retrieveCheckoutSession` reads it
   * back FROM STRIPE, which is the only party that knows whether money moved.
   */
  async createOneTimeCheckoutSession(opts: OneTimeCheckoutOpts): Promise<{ sessionId: string; checkoutUrl: string }> {
    return this.openCheckout(opts, {
      mode: 'payment',
      lineItems: [{ quantity: billingQuantity(opts.quantity), currency: opts.currency, unitAmountCents: opts.amountCents, name: opts.productName }],
      metadata: opts.metadata,
      idempotencyKey: opts.idempotencyKey,
      ...(opts.saveCardForOffSession
        ? { extraParams: { 'payment_intent_data[setup_future_usage]': 'off_session', customer_creation: 'always' } }
        : {}),
    }, 'Stripe checkout error').then(checkoutLink);
  }

  /**
   * A RECURRING purchase of somebody else's app.
   *
   * `mode=subscription` with inline `price_data` carrying a `recurring[interval]`
   * — no pre-created Price object, because the seller sets the price on their
   * listing and changes it whenever they like; a Price per listing per change is
   * a catalogue we would then have to reconcile. The descriptor mirrors the
   * metadata onto the subscription, so a renewal invoice — which arrives months
   * later with no session — still says which app and which subscriber it is for.
   */
  async createSubscriptionCheckoutSession(opts: SubscriptionCheckoutOpts): Promise<{ sessionId: string; checkoutUrl: string }> {
    return this.openCheckout(opts, {
      mode: 'subscription',
      lineItems: [{ quantity: 1, currency: opts.currency, unitAmountCents: opts.amountCents, interval: opts.interval, name: opts.productName }],
      metadata: opts.metadata,
      idempotencyKey: opts.idempotencyKey,
    }, 'Stripe subscription checkout error').then(checkoutLink);
  }

  // ── Connect: the tenant's OWN merchant account (FO-C4) — see ./stripeConnect ──

  async createConnectedAccount(opts: { email?: string | null; country?: string | null; metadata: Record<string, string> }): Promise<{ accountId: string }> {
    this.requireConfigured();
    return createConnectedAccount(this.config.secretKey, opts);
  }

  async createConnectedAccountLink(opts: { accountId: string; returnUrl: string; refreshUrl: string }): Promise<{ url: string }> {
    this.requireConfigured();
    return createConnectedAccountLink(this.config.secretKey, opts);
  }

  async connectedAccountStatus(accountId: string): Promise<ConnectedAccountStatus> {
    this.requireConfigured();
    return connectedAccountStatus(this.config.secretKey, accountId);
  }

  /**
   * A hosted page where the TENANT's customer pays the TENANT's invoice.
   *
   * `transfer_data[destination]` sends the money to the tenant; `on_behalf_of` makes
   * them the merchant of record, so the statement descriptor, the settlement currency
   * and the dispute liability are all theirs rather than ours.
   *
   * NO `application_fee_amount`. Builderforce is not a party to a tenant invoicing
   * their own customer, and a silent percentage on somebody else's revenue is not a
   * thing to add without saying so on a pricing page.
   */
  async createInvoicePaymentLink(opts: InvoicePaymentLinkOpts): Promise<{ sessionId: string; checkoutUrl: string }> {
    return this.openCheckout(opts, {
      mode: 'payment',
      lineItems: [{ quantity: 1, currency: opts.currency, unitAmountCents: opts.amountCents, name: opts.productName }],
      metadata: opts.metadata,
      extraParams: {
        'payment_intent_data[transfer_data][destination]': opts.merchantAccountId,
        'payment_intent_data[on_behalf_of]': opts.merchantAccountId,
      },
      idempotencyKey: opts.idempotencyKey,
    }, 'Stripe invoice payment link error').then(checkoutLink);
  }

  /** ONE form-encoded POST to Stripe — the helper lives in `./stripeHttp`. */
  private stripePost<T>(url: string, params: URLSearchParams, failure: string, idempotencyKey?: string): Promise<T> {
    return stripePostWith<T>(this.config.secretKey, url, params, failure, idempotencyKey);
  }

  async retrieveCheckoutSession(sessionId: string): Promise<RetrievedCheckoutSession | null> {
    this.requireConfigured();
    return retrieveCheckoutSession(this.config.secretKey, sessionId);
  }

  async addInvoiceItem(opts: InvoiceItemOpts): Promise<{ itemId: string } | null> {
    return addInvoiceItem(this.config.secretKey, opts);
  }

  async createCardValidationSession(opts: CardValidationSessionOpts): Promise<CardValidationSessionResult> {
    this.requireConfigured();
    return createCardValidationSession(this.config.secretKey, opts);
  }

  async detachCards(opts: { paymentMethodId?: string | null; externalCustomerId?: string | null }): Promise<number> {
    this.requireConfigured();
    return detachCards(this.config.secretKey, opts);
  }

  async cancelSubscription(externalSubscriptionId: string): Promise<void> {
    this.requireConfigured();
    // DELETE is naturally idempotent at Stripe (a re-cancel is a no-op), which ignores
    // `Idempotency-Key` on DELETE — so none is sent.
    const res = await stripeRequest(
      this.config.secretKey,
      `https://api.stripe.com/v1/subscriptions/${externalSubscriptionId}`,
      { method: 'DELETE' },
    );

    if (!res.ok) {
      const err = await res.json() as { error?: { message?: string } };
      throw new Error(`Stripe cancel error: ${err?.error?.message ?? res.status}`);
    }
  }

  async parseWebhook(rawBody: string, signatureHeader: string): Promise<WebhookEvent | null> {
    // Verify Stripe webhook signature using Web Crypto (Workers-compatible)
    this.requireWebhookConfigured();
    const verified = await verifyStripeSignature(rawBody, signatureHeader, this.config.webhookSecret);
    if (!verified) throw new Error('Invalid Stripe webhook signature');

    const event = JSON.parse(rawBody) as StripeEvent;
    return stripeWebhookEvent(event, this.config.secretKey, (url) => this.fetchCard(url));
  }

  /** The card behind an expanded Stripe URL (see {@link fetchStripeCard}). */
  private fetchCard(url: string) {
    return fetchStripeCard(this.config.secretKey, url);
  }
}

