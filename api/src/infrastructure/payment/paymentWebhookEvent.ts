import type { RefundProgress } from '@builderforce/spend-contract';
import type { TenantBillingCycle, TenantPlan } from '../../domain/shared/types';

/**
 * Normalised webhook event — provider-specific payloads are translated into this shape.
 * The webhook route handler calls tenantService methods based on `type`.
 */
export interface WebhookEvent {
  type:
    | 'subscription.activated'   // new subscription created and paid
    | 'subscription.renewed'     // recurring payment succeeded
    | 'subscription.cancelled'   // customer or admin cancelled
    | 'subscription.past_due'    // payment failed, grace period
    | 'payment.succeeded'        // one-off or first payment succeeded
    | 'payment.failed'           // payment declined
    | 'card.validated'           // explicit card-validation (SetupIntent) succeeded
    | 'card.validation_failed'   // explicit card-validation could not complete
    | 'addon.activated'
    | 'addon.past_due'
    | 'addon.cancelled'
    /**
     * A MARKETPLACE EXTENSION's subscription changed (PRD 24 §5.4).
     *
     * These are separate event types and not the `subscription.*` ones for the
     * same reason `addon.*` are: a tenant's workspace can carry more than one
     * recurring charge, and only ONE of them is the platform plan. An extension
     * subscription arriving as `subscription.cancelled` would cancel the
     * customer's BuilderForce plan because a vendor's card expired — the exact
     * failure the business-phone branch in `parseWebhook` already exists to
     * prevent, applied to the second thing that recurs.
     *
     * They are addressed by `externalSubscriptionId`, which is the identity the
     * install stored, rather than by customer: one workspace can subscribe to
     * several extensions under one Stripe customer.
     */
    | 'extension.subscription.activated'
    | 'extension.subscription.past_due'
    | 'extension.subscription.cancelled'
    /**
     * A TENANT's own invoice was paid by THEIR customer (FO-C4).
     *
     * Settled exactly like `checkout.completed` — by the purchase registry, keyed
     * on `purchaseKind` — but it keeps its own name because workspace
     * `integration` triggers subscribe to `invoice.paid`, and because the tenant
     * on it is the SELLER rather than a buyer.
     */
    | 'invoice.paid'
    /**
     * A pay-once purchase of one of the platform's OWN flows — a credit pack, a
     * workforce agent — named by `purchaseKind` and settled through the purchase
     * registry (`application/billing/purchaseRegistry.ts`).
     *
     * It exists so a paid one-off session can never be read as a plan activation.
     * Before it, any `mode: 'payment'` session whose kind `parseWebhook` did not
     * name fell through to `subscription.activated` (defaulting to Pro), and only
     * a customer-id lookup that happened to miss kept it from upgrading a workspace.
     */
    | 'checkout.completed'
    /**
     * Money for a pay-once purchase went BACK to the buyer: a full refund
     * (`charge.refunded`) or a dispute (`charge.dispute.*`). Carries the purchase's
     * signed metadata (`purchaseKind`, ...) so the purchase registry can hand it to
     * that flow's reverser, which takes back what the flow granted.
     */
    | 'purchase.reversed'
    /**
     * A PLAN subscription's invoice was paid (Stripe `invoice.paid`): one paid billing period.
     * Triggers the period's AI-credit allowance grant only — it never moves the plan.
     */
    | 'subscription.invoice_paid';

  /** Use this to look up the tenant */
  externalCustomerId: string;
  externalSubscriptionId: string;
  /** Signed tenant metadata on card-setup events. This lets a first-time Free
   * tenant be linked to the Customer Stripe creates when Checkout completes. */
  tenantId?: number;

  /** Present on activation/renewal events */
  billingCycle?: TenantBillingCycle;
  billingEmail?: string;
  /** Which plan is being activated (Teams vs Pro); defaults to Pro if absent */
  targetPlan?: TenantPlan.PRO | TenantPlan.TEAMS;
  /** Number of seats — present on Teams activations */
  seats?: number;
  /** Card details returned by the provider after payment (not entered by user) */
  paymentBrand?: string;
  paymentLast4?: string;
  /** The provider's payment-method id for that card. Persisted so a later
   *  removal/replace can detach exactly this card instead of sweeping the
   *  customer — see migration 0346. */
  paymentMethodId?: string;
  /** Signed Checkout metadata used to finalize a reserved one-time discount. */
  discountRedemptionId?: string;
  /** Signed checkout/subscription metadata identifying the attributed referral. */
  salesReferralId?: string;
  /**
   * The flow that opened the session, from its signed metadata. Any event that
   * carries one belongs to that flow's own bounded context and never moves the
   * workspace plan (`TenantService.handleWebhookEvent` returns early on it).
   */
  purchaseKind?: string;
  /** `checkout.completed` / `invoice.paid` — the session's signed metadata, for the settler to read. */
  metadata?: Record<string, string>;
  /** `purchase.reversed` — the payment intent that was refunded or disputed: the key the original credit was written under. */
  paymentRef?: string;
  /** `purchase.reversed` from a refund: the charge's distinct refunds (`full` once all of it went back). Absent = a dispute, or a full refund of unknown refunds. */
  refundProgress?: RefundProgress;
  activationCents?: number;
  monthlyCents?: number;
  cartId?: string;
  /** A one-off settlement's checkout session — re-read from the processor on handling. */
  checkoutSessionId?: string;

  /** `subscription.invoice_paid` — the paid period (ISO instants) and the invoice that paid it. */
  periodStart?: string;
  periodEnd?: string;
  invoiceId?: string;

  /** Raw provider-specific data for logging/debugging */
  raw: unknown;
}
