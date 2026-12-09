/**
 * Stripe event → `WebhookEvent`. The signature check and the JSON parse stay in
 * `StripeProvider.parseWebhook`; this is the translation of an already-verified
 * event, one `case` per Stripe event type.
 */

import type { WebhookEvent } from './PaymentProvider';
import { stripePurchaseReversal } from './stripePurchaseReversal';
import { stripeSubscriptionInvoicePaid } from './stripeSubscriptionInvoice';
import { signedTenantField } from './signedTenantId';
import { billedMonthlyCentsField, type StripeSubscriptionJson } from './stripeSubscriptionItem';
import { stripeRequest } from './stripeHttp';
import { reportCaughtError } from '../../application/observability/caughtErrorReporter';
import { TenantBillingCycle, TenantPlan } from '../../domain/shared/types';

export type StripeEvent = { type: string; data: { object: Record<string, unknown> } };

/** Reads an expanded card off a Stripe URL; the provider supplies it so the seam stays mockable. */
export type CardReader = (url: string) => Promise<{ brand?: string; last4?: string; id?: string } | undefined>;

interface StripePaymentMethod {
  /** The `pm_…` handle a detach targets (migration 0346). Present whenever the
   *  payment method was expanded rather than returned as a bare id string. */
  id?: string;
  card?: { brand?: string; last4?: string } | null;
}

/** The subset of Stripe objects `fetchStripeCard` can pull an expanded card off. */
interface StripeCardCarrier {
  /** SetupIntent */
  payment_method?: StripePaymentMethod | null;
  /** Subscription */
  default_payment_method?: StripePaymentMethod | null;
  /** Subscription fallback, when no default payment method is set */
  latest_invoice?: { payment_intent?: { payment_method?: StripePaymentMethod | null } | null } | null;
}

/**
 * Best-effort card brand/last4 for display ("Visa ••1234"), given a Stripe URL that
 * expands the payment method. Handles both the SetupIntent shape (`payment_method`)
 * and the Subscription shape (`default_payment_method`, falling back to the latest
 * invoice's payment intent). Returns undefined on any failure — these details are
 * cosmetic and must never fail an otherwise-good webhook, in which case the tenant's
 * existing brand/last4 is left untouched.
 */
export async function fetchStripeCard(secretKey: string, url: string): Promise<{ brand?: string; last4?: string; id?: string } | undefined> {
  try {
    const res = await stripeRequest(secretKey, url);
    if (!res.ok) return undefined;
    const body = await res.json() as StripeCardCarrier;
    // Keep the payment METHOD alongside its card details — the method's id is
    // what a later detach needs, and reading it here means the two can't drift.
    const pm =
      body.payment_method ??
      body.default_payment_method ??
      body.latest_invoice?.payment_intent?.payment_method;
    const card = pm?.card;
    if (!card) return undefined;
    return {
      ...(card.brand ? { brand: card.brand } : {}),
      ...(card.last4 ? { last4: card.last4 } : {}),
      ...(pm?.id ? { id: pm.id } : {}),
    };
  } catch (error) {
    reportCaughtError(error, { source: 'StripeProvider', operation: 'fetchCard' });
    return undefined;
  }
}

/**
 * Translate a Stripe subscription status into a billing verdict.
 * Returns null for statuses that must NOT move the tenant's plan either way.
 * See: https://stripe.com/docs/api/subscriptions/object#subscription_object-status
 */
function mapSubscriptionStatus(status: string): WebhookEvent['type'] | null {
  switch (status) {
    case 'active':
    case 'trialing':
      return 'subscription.renewed';
    case 'past_due':
    case 'unpaid':
      return 'subscription.past_due';
    case 'canceled':
      return 'subscription.cancelled';
    // incomplete / incomplete_expired / paused carry no verdict: the customer either
    // hasn't paid yet or is deliberately suspended. `customer.subscription.deleted`
    // handles real terminations.
    default:
      return null;
  }
}

/**
 * The add-on lifecycle a self-named subscription's Stripe status maps onto — the
 * same three verdicts {@link mapSubscriptionStatus} gives a plan, for a recurring
 * charge that is NOT the plan. Null for statuses that carry no verdict.
 */
function addonStateOf(status: string): 'addon.activated' | 'addon.past_due' | 'addon.cancelled' | null {
  switch (status) {
    case 'active':
    case 'trialing':
      return 'addon.activated';
    case 'past_due':
    case 'unpaid':
      return 'addon.past_due';
    case 'canceled':
      return 'addon.cancelled';
    default:
      return null;
  }
}

const emailOf = (obj: Record<string, unknown>): string | undefined =>
  (obj['customer_email'] as string | undefined) ??
  (obj['customer_details'] as Record<string, string> | undefined)?.['email'];

async function checkoutCompleted(event: StripeEvent, secretKey: string, fetchCard: CardReader): Promise<WebhookEvent | null> {
  const obj = event.data.object;
  const meta = (obj['metadata'] ?? {}) as Record<string, string>;
  const sub = obj['subscription'] as string | null;
  const customer = obj['customer'] as string;

  // `setup` mode = the explicit CARD-VALIDATION flow (a $0 SetupIntent), not a
  // subscription purchase. Stripe reuses checkout.session.completed for both, so
  // branch on mode BEFORE the subscription mapping below (a setup session has no
  // subscription and would otherwise activate a plan the tenant never bought).
  if (obj['mode'] === 'setup') {
    const setupIntentId = obj['setup_intent'] as string | null;
    const card = setupIntentId
      ? await fetchCard(`https://api.stripe.com/v1/setup_intents/${setupIntentId}?expand[]=payment_method`)
      : undefined;
    return {
      type: 'card.validated',
      externalCustomerId: customer,
      externalSubscriptionId: '',
      ...signedTenantField(meta, 'tenantId'),
      billingEmail: emailOf(obj),
      ...(card?.brand ? { paymentBrand: card.brand } : {}),
      ...(card?.last4 ? { paymentLast4: card.last4 } : {}),
      // The handle a later remove/replace detaches by (migration 0346).
      ...(card?.id ? { paymentMethodId: card.id } : {}),
      raw: event,
    };
  }

  // A marketplace listing purchase is `mode: 'payment'` with
  // `purchaseKind: marketplace_listing`. It falls through to the self-named
  // ownFlow below (`checkout.completed`) so the purchase registry settles
  // it the same way a workforce agent or skill is settled. Stamping
  // `tenantId` (in addition to `buyerTenantId`) on the session is what
  // lets ownFlow fill `event.tenantId`. A knowledge listing
  // (`knowledge_listing`) is settled by kind the same way.

  // A TENANT's own invoice, paid by THEIR customer (FO-C4). Settled by the
  // purchase registry like any self-named purchase, but it keeps its OWN event
  // name: `invoice.paid` is what workspace `integration` triggers subscribe to,
  // and the tenant on it is the SELLER (`invoiceTenantId`), not a buyer.
  if (meta['purchaseKind'] === 'tenant_invoice') {
    return {
      type: 'invoice.paid',
      purchaseKind: 'tenant_invoice',
      checkoutSessionId: obj['id'] as string,
      metadata: meta,
      ...signedTenantField(meta, 'invoiceTenantId'),
      externalCustomerId: customer ?? '',
      externalSubscriptionId: '',
      billingEmail: emailOf(obj),
      raw: event,
    };
  }

  if (meta['purchaseKind'] === 'business_phone') {
    return {
      type: 'addon.activated', purchaseKind: 'business_phone',
      activationCents: Number(meta['activationCents']), monthlyCents: Number(meta['monthlyCents']),
      cartId: meta['cartId'],
      ...signedTenantField(meta, 'tenantId'),
      externalCustomerId: customer, externalSubscriptionId: sub ?? '',
      billingEmail: emailOf(obj), raw: event,
    };
  }
  // EVERY OTHER FLOW THAT NAMES ITSELF. A credit pack, a workforce agent, a
  // site or Spawn subscription, an extension plan: each stamps `purchaseKind`
  // on its session, and none of them is the workspace's Builderforce plan. They
  // used to fall through to the plan activation below (defaulting to Pro); now
  // they arrive as their own event and are settled by the purchase registry.
  const ownFlow = meta['purchaseKind'];
  if (ownFlow) {
    const common = {
      purchaseKind: ownFlow,
      checkoutSessionId: obj['id'] as string,
      ...signedTenantField(meta, 'tenantId'),
      externalCustomerId: customer ?? '',
      billingEmail: emailOf(obj),
      metadata: meta,
      raw: event,
    };
    return obj['mode'] === 'subscription'
      ? { type: 'addon.activated', externalSubscriptionId: sub ?? '', ...common }
      : { type: 'checkout.completed', externalSubscriptionId: '', ...common };
  }

  const rawSeats = parseInt(meta['seats'] ?? '1', 10);

  // A Checkout Session carries no card details of its own, so read them off the
  // subscription's payment method.
  const card = sub
    ? await fetchCard(
        `https://api.stripe.com/v1/subscriptions/${sub}` +
          '?expand[]=default_payment_method&expand[]=latest_invoice.payment_intent.payment_method',
      )
    : undefined;

  return {
    type: 'subscription.activated',
    ...signedTenantField(meta, 'tenantId'),
    ...(meta['discountRedemptionId'] ? { discountRedemptionId: meta['discountRedemptionId'] } : {}),
    ...(meta['salesReferralId'] ? { salesReferralId: meta['salesReferralId'] } : {}),
    externalCustomerId: customer,
    externalSubscriptionId: sub ?? '',
    billingCycle: (meta['billingCycle'] as TenantBillingCycle) ?? TenantBillingCycle.MONTHLY,
    billingEmail: emailOf(obj) ?? meta['billingEmail'],
    targetPlan: (meta['targetPlan'] as TenantPlan.PRO | TenantPlan.TEAMS | undefined) ?? TenantPlan.PRO,
    seats: isNaN(rawSeats) ? 1 : rawSeats,
    ...(card?.brand ? { paymentBrand: card.brand } : {}),
    ...(card?.last4 ? { paymentLast4: card.last4 } : {}),
    raw: event,
  };
}

function subscriptionUpdated(event: StripeEvent): WebhookEvent | null {
  const obj = event.data.object;
  const status = obj['status'] as string;
  const customer = obj['customer'] as string;
  const meta = (obj['metadata'] ?? {}) as Record<string, string>;
  if (meta['purchaseKind'] === 'business_phone') {
    const addonType = addonStateOf(status);
    return addonType ? { type: addonType, purchaseKind: 'business_phone', activationCents: Number(meta['activationCents']), monthlyCents: Number(meta['monthlyCents']), ...signedTenantField(meta, 'tenantId'), externalCustomerId: customer, externalSubscriptionId: obj['id'] as string, raw: event } : null;
  }

  // A MARKETPLACE EXTENSION plan, not the workspace's own. Branched here
  // for the same reason the add-on above is: falling through would let a
  // vendor subscription's status change move the customer's BuilderForce
  // plan, so a failed card on a $9 payroll connector would downgrade the
  // whole workspace.
  if (meta['purchaseKind'] === 'extension_plan') {
    const extType = status === 'active' || status === 'trialing' ? 'extension.subscription.activated'
      : status === 'past_due' || status === 'unpaid' ? 'extension.subscription.past_due'
        : status === 'canceled' ? 'extension.subscription.cancelled' : null;
    return extType
      ? { type: extType, purchaseKind: 'extension_plan', externalCustomerId: customer, externalSubscriptionId: obj['id'] as string, raw: event }
      : null;
  }

  // Any other self-named subscription (Spawn, a site subscription) is an
  // add-on of its own flow, for the reason the two branches above give.
  if (meta['purchaseKind']) {
    const addonType = addonStateOf(status);
    return addonType
      ? {
          type: addonType,
          purchaseKind: meta['purchaseKind'],
          ...signedTenantField(meta, 'tenantId'),
          externalCustomerId: customer,
          externalSubscriptionId: obj['id'] as string,
          // What the item bills NOW: after a price migration the signed metadata still names the
          // checkout's amount, and recording that would undo the migration on every update.
          ...billedMonthlyCentsField(obj as StripeSubscriptionJson),
          metadata: meta,
          raw: event,
        }
      : null;
  }

  // Only statuses that carry an actual billing verdict may move the tenant's
  // plan. Anything else (incomplete, paused, …) is acknowledged and ignored —
  // treating them as a renewal would activate a plan that was never paid for.
  const mapped = mapSubscriptionStatus(status);
  if (!mapped) return null;

  return {
    type: mapped,
    externalCustomerId: customer,
    externalSubscriptionId: obj['id'] as string,
    billingCycle: (meta['billingCycle'] as TenantBillingCycle | undefined),
    raw: event,
  };
}

function subscriptionDeleted(event: StripeEvent): WebhookEvent {
  const obj = event.data.object;
  const meta = (obj['metadata'] ?? {}) as Record<string, string>;
  const ids = { externalCustomerId: obj['customer'] as string, externalSubscriptionId: obj['id'] as string };
  if (meta['purchaseKind'] === 'business_phone') {
    return { type: 'addon.cancelled', purchaseKind: 'business_phone', activationCents: Number(meta['activationCents']), monthlyCents: Number(meta['monthlyCents']), ...signedTenantField(meta, 'tenantId'), ...ids, raw: event };
  }
  // Same branch, same reason as `customer.subscription.updated` above.
  if (meta['purchaseKind'] === 'extension_plan') {
    return { type: 'extension.subscription.cancelled', purchaseKind: 'extension_plan', ...ids, raw: event };
  }
  if (meta['purchaseKind']) {
    return {
      type: 'addon.cancelled',
      purchaseKind: meta['purchaseKind'],
      ...signedTenantField(meta, 'tenantId'),
      ...ids,
      ...billedMonthlyCentsField(obj as StripeSubscriptionJson),
      metadata: meta,
      raw: event,
    };
  }
  return { type: 'subscription.cancelled', ...ids, raw: event };
}

/**
 * THE CARD WENT AWAY.
 *
 * `card_validated_at` was stamped once and only `setup_intent.setup_failed`
 * ever cleared it — so a card that later expired, was removed by the customer,
 * or was detached after a failed charge kept PREMIUM unlocked indefinitely. The
 * validation is a claim about a card that still exists; when the card stops
 * existing the claim has to stop with it.
 *
 * `payment_method.detached` fires whether the removal came from the customer
 * portal, from our own replace flow, or from Stripe expiring it. The replace
 * case is harmless: the replacement's `card.validated` has already landed by
 * the time we detach the displaced card (see the webhook route's ordering), so
 * this arrives at an already-revalidated row and the tenant never loses access.
 */
function paymentMethodDetached(event: StripeEvent): WebhookEvent | null {
  const customer = event.data.object['customer'];
  // A detach event carries the customer it was detached FROM. Without one there
  // is nothing to resolve the tenant by, so acknowledge and ignore rather than
  // guess — clearing the wrong tenant's premium would be far worse than missing
  // one revocation, which the staleness window catches anyway.
  if (typeof customer !== 'string' || !customer) return null;
  return { type: 'card.validation_failed', externalCustomerId: customer, externalSubscriptionId: '', raw: event };
}

function paymentFailed(event: StripeEvent): WebhookEvent {
  const obj = event.data.object;
  return {
    type: 'payment.failed',
    externalCustomerId: obj['customer'] as string,
    externalSubscriptionId: obj['subscription'] as string ?? '',
    raw: event,
  };
}

function setupFailed(event: StripeEvent): WebhookEvent {
  const obj = event.data.object;
  const meta = (obj['metadata'] ?? {}) as Record<string, string>;
  return {
    type: 'card.validation_failed',
    externalCustomerId: obj['customer'] as string,
    externalSubscriptionId: '',
    ...signedTenantField(meta, 'tenantId'),
    raw: event,
  };
}

type StripeEventHandler = (event: StripeEvent, secretKey: string, fetchCard: CardReader) => Promise<WebhookEvent | null> | WebhookEvent | null;

/** One handler per Stripe event type. The keys ARE the handled set ({@link STRIPE_HANDLED_EVENT_TYPES}), so the dispatch and the webhook-endpoint registration cannot drift. */
const STRIPE_EVENT_HANDLERS: Readonly<Record<string, StripeEventHandler>> = {
  'checkout.session.completed': (event, secretKey, fetchCard) => checkoutCompleted(event, secretKey, fetchCard),
  'customer.subscription.updated': (event) => subscriptionUpdated(event),
  'customer.subscription.deleted': (event) => subscriptionDeleted(event),
  // A PLAN subscription's paid period — the monthly AI-credit grant. See stripeSubscriptionInvoice.ts.
  'invoice.paid': (event) => stripeSubscriptionInvoicePaid(event),
  'invoice.payment_failed': (event) => paymentFailed(event),
  'payment_method.detached': (event) => paymentMethodDetached(event),
  'setup_intent.setup_failed': (event) => setupFailed(event),
  // A FULL refund or a LOST dispute of a pay-once purchase — see stripePurchaseReversal.ts.
  'charge.refunded': (event, secretKey) => stripePurchaseReversal(event, secretKey),
  'charge.dispute.closed': (event, secretKey) => stripePurchaseReversal(event, secretKey),
};

/** Every Stripe event type the webhook handler acts on: what the Stripe webhook endpoint must have enabled. */
export const STRIPE_HANDLED_EVENT_TYPES: readonly string[] = Object.freeze(Object.keys(STRIPE_EVENT_HANDLERS));

export async function stripeWebhookEvent(event: StripeEvent, secretKey: string, fetchCard: CardReader): Promise<WebhookEvent | null> {
  if (!Object.hasOwn(STRIPE_EVENT_HANDLERS, event.type)) return null; // unhandled event type — not an error
  return STRIPE_EVENT_HANDLERS[event.type]!(event, secretKey, fetchCard);
}
