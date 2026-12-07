/**
 * WHO SETTLES A SELF-NAMED PURCHASE THAT ARRIVED BY WEBHOOK.
 *
 * Every flow that opens its own checkout stamps a `purchaseKind` on it. The
 * webhook parser turns those sessions into `checkout.completed` (pay-once) and
 * `addon.*` (recurring) events instead of plan activations, and this registry is
 * where each kind says how it is settled. A new flow is a row here, not another
 * branch in the webhook route.
 *
 * A kind with no row is acknowledged and left alone: its redirect leg is the
 * only door it has, which is a deliberate choice for that flow, not an error.
 *
 * One-off settlers return `null` when the signed metadata does not name what they
 * need (unretryable — acknowledged), otherwise whether the settlement applied.
 * They re-read the session from the processor themselves, so a webhook can never
 * grant what the processor does not confirm.
 *
 * ORDER REFUNDERS are the other direction: the one refund route
 * (`refundListingOrder`) hands an order whose number names a self-settled flow to
 * that flow's refunder, so a refund reverses what the flow granted — a recording
 * pack's unused credits — rather than revoking a marketplace licence it never sold.
 */
import type { Db } from '../../infrastructure/database/connection';
import type { Env } from '../../env';
import type { WebhookEvent } from '../../infrastructure/payment/PaymentProvider';
import { signedTenantId } from '../../infrastructure/payment/signedTenantId';
import { PREPAID_PACK_PRODUCTS } from './prepaidPackProducts';
import { prepaidPackSettler } from './prepaidPacks';
import type { RefundProgress } from '@builderforce/spend-contract';
import { prepaidPackReverser } from './prepaidPackReversal';
import { PLAN_INVOICE_REVERSAL_KIND } from '../../infrastructure/payment/stripePurchaseReversal';
import { reversePlanInvoiceGrant } from '../credits/planCreditReversal';
import { AGENT_PURCHASE_KIND, completeAgentCheckout } from '../marketplace/agentCommerce';
import { VOICE_PURCHASE_KIND, completeVoiceCheckout, reverseVoicePurchase } from '../studio/voiceCommerce';
import { SKILL_PURCHASE_KIND, completeSkillCheckout } from '../marketplace/skillCommerce';
import {
  MARKETPLACE_LISTING_KIND,
  completeListingCheckout,
  recordMarketplaceListingEvent,
} from '../marketplace/listingCommerce';
import { recordBusinessPhoneEvent } from '../tenant/businessPhoneSubscription';
import { recordManagedAgentHostEvent, MANAGED_AGENT_HOST_KIND } from '../tenant/managedAgentHostSubscription';
import { deprovisionOccupyingManagedAgentHosts } from '../tenant/managedAgentHostProvision';
import { managedAgentHostContainerRuntime } from '../tenant/managedAgentHostRuntime';
import { recordSpawnPlanEvent, SPAWN_PLAN_KIND } from '../spawn/spawnMembership';
import { KNOWLEDGE_PURCHASE_KIND, completeKnowledgeCheckout } from '../knowledge/knowledgeCommerce';
import { TENANT_INVOICE_KIND, settleInvoiceCheckout } from '../finance/receivables';
import { REPLAY_PACK_ORDER_PREFIX, refundReplayPackOrder } from '../commerce/replayPackSettlement';

interface OneOffSettlement {
  checkoutSessionId: string;
  tenantId?: number;
  metadata: Record<string, string>;
}

type OneOffSettler = (db: Db, env: Env, settlement: OneOffSettlement) => Promise<boolean | null>;
type AddonRecorder = (db: Db, env: Env, event: WebhookEvent) => Promise<boolean>;
type OrderRefunder = (
  db: Db,
  env: Env,
  input: { tenantId: number; orderId: number; actorRef: string },
) => Promise<{ refundedCents: number }>;

const ONE_OFF_SETTLERS: Readonly<Record<string, OneOffSettler>> = {
  // Wallet packs (comms credit, Spawn tokens, recording packs): one settler per
  // product, all the one `completePrepaidPack` flow. Credits are keyed on the payment,
  // so the redirect and the webhook — and a webhook delivered twice — credit once.
  ...Object.fromEntries(PREPAID_PACK_PRODUCTS.map((product) => [product.kind, prepaidPackSettler(product)])),
  [AGENT_PURCHASE_KIND]: async (db, env, { checkoutSessionId, metadata }) => {
    const tenantId = signedTenantId(metadata, 'buyerTenantId');
    const buyerUserId = metadata.buyerUserId;
    if (tenantId === null || !buyerUserId) return null;
    await completeAgentCheckout(db, env, { tenantId, buyerUserId, checkoutSessionId });
    return true;
  },
  // A marketplace voice: bought by a user for a workspace; grants a voice license.
  [VOICE_PURCHASE_KIND]: async (db, env, { checkoutSessionId, metadata }) => {
    const tenantId = signedTenantId(metadata, 'buyerTenantId');
    const buyerUserId = metadata.buyerUserId;
    if (tenantId === null || !buyerUserId) return null;
    return (await completeVoiceCheckout(db, env, { tenantId, buyerUserId, checkoutSessionId })).applied;
  },
  // USER-scoped: a skill/persona is bought by a person from the marketing
  // marketplace, where no workspace need exist. The settler reads buyerUserId
  // from signed metadata rather than requiring a tenant id.
  [SKILL_PURCHASE_KIND]: async (db, env, { checkoutSessionId, metadata }) => {
    const buyerUserId = metadata.buyerUserId;
    if (!buyerUserId) return null;
    await completeSkillCheckout(db, env, { buyerUserId, checkoutSessionId });
    return true;
  },
  [MARKETPLACE_LISTING_KIND]: async (db, env, { checkoutSessionId, metadata }) => {
    const tenantId = signedTenantId(metadata, 'buyerTenantId', 'tenantId');
    const buyerRef = metadata.buyerRef;
    if (tenantId === null || !buyerRef) return null;
    await completeListingCheckout(db, env, { tenantId, buyerRef, checkoutSessionId });
    return true;
  },
  // A knowledge listing is bought by a USER on behalf of a workspace; both are
  // in the signed metadata, and both must match on the redirect leg too.
  [KNOWLEDGE_PURCHASE_KIND]: async (db, env, { checkoutSessionId, metadata }) => {
    const tenantId = signedTenantId(metadata, 'buyerTenantId');
    const buyerUserId = metadata.buyerUserId;
    if (tenantId === null || !buyerUserId) return null;
    await completeKnowledgeCheckout(db, env, { tenantId, buyerUserId, checkoutSessionId });
    return true;
  },
  // A TENANT's own invoice paid by THEIR customer (FO-C4). The tenant here is the
  // SELLER (`invoiceTenantId`), never a buyer workspace; reports whether it applied
  // because a second arrival of a settled receivable applies nothing.
  [TENANT_INVOICE_KIND]: async (db, env, { checkoutSessionId, metadata }) => {
    const tenantId = signedTenantId(metadata, 'invoiceTenantId');
    const invoiceRef = metadata.invoiceRef;
    if (tenantId === null || !invoiceRef) return null;
    return (await settleInvoiceCheckout(db, env, { tenantId, invoiceRef, checkoutSessionId })).applied;
  },
};

/** Order-number prefix → the flow that refunds such an order. */
const ORDER_REFUNDERS: Readonly<Record<string, OrderRefunder>> = {
  [REPLAY_PACK_ORDER_PREFIX]: (db, env, input) => refundReplayPackOrder(db, env, input),
};

/**
 * Purchase kind → the flow that takes back what a purchase granted when the money
 * went back to the buyer (a full or partial refund, or a dispute, as `purchase.reversed`).
 * The processor's refund/dispute events carry no order number, only the purchase's
 * signed metadata, so these key on `purchaseKind` rather than on an order prefix.
 * Reversers are idempotent, so a redelivered event is a no-op. Resolves to whether
 * this call reversed anything, or null when the metadata names nothing to reverse.
 */
type PurchaseReverser = (
  db: Db,
  env: Env,
  input: { metadata: Record<string, string>; paymentRef?: string; refundProgress?: RefundProgress },
) => Promise<boolean | null>;

/** A reverser that undoes a whole grant (a licence) acts on a FULL refund only; a partial one is acknowledged. */
const fullRefundOnly = (reverse: PurchaseReverser): PurchaseReverser =>
  async (db, env, input) => (input.refundProgress && !input.refundProgress.full ? false : reverse(db, env, input));

const PURCHASE_REVERSERS: Readonly<Record<string, PurchaseReverser>> = {
  // Wallet packs that claw back on a refund (AI credits, API top-ups): a refund entry on the wallet
  // the pack credited, which may take it below zero and so block paid usage until it is topped up.
  ...Object.fromEntries(
    PREPAID_PACK_PRODUCTS.filter((product) => product.reversesOnRefund).map((product) => [product.kind, prepaidPackReverser(product)]),
  ),
  [VOICE_PURCHASE_KIND]: fullRefundOnly(async (db, env, { metadata }) => {
    const tenantId = signedTenantId(metadata, 'buyerTenantId');
    const cloneId = Number(metadata.cloneId);
    if (tenantId === null || !Number.isInteger(cloneId) || cloneId <= 0) return null;
    return (await reverseVoicePurchase(db, env, { tenantId, cloneId })).reversed;
  }),
  // A fully refunded plan invoice: the period's credit grant, pro rata (rule in planCreditReversal.ts).
  [PLAN_INVOICE_REVERSAL_KIND]: fullRefundOnly(reversePlanInvoiceGrant),
};

const ADDON_RECORDERS: Readonly<Record<string, AddonRecorder>> = {
  business_phone: async (db, _env, event) => {
    await recordBusinessPhoneEvent(db, event);
    return true;
  },
  [MANAGED_AGENT_HOST_KIND]: async (db, env, event) => {
    await recordManagedAgentHostEvent(db, event);
    if (event.type === 'addon.cancelled' && event.tenantId) {
      await deprovisionOccupyingManagedAgentHosts(db, event.tenantId, {
        runtime: managedAgentHostContainerRuntime(env),
        env,
      });
    }
    return true;
  },
  [SPAWN_PLAN_KIND]: recordSpawnPlanEvent,
  // Pay-once listings settle on `checkout.completed` via the one-off settler.
  // This recorder is the close-the-tab path for an `addon.*` event that still
  // names the kind — same grant, re-read from Stripe.
  [MARKETPLACE_LISTING_KIND]: recordMarketplaceListingEvent,
};

/** The settler for a pay-once kind, or null when it settles only on its redirect. */
export function oneOffSettlerFor(kind: string | undefined): OneOffSettler | null {
  return (kind && ONE_OFF_SETTLERS[kind]) || null;
}

/** The reverser for a pay-once kind whose money went back, or null when the kind has none. */
export function purchaseReverserFor(kind: string | undefined): PurchaseReverser | null {
  return (kind && PURCHASE_REVERSERS[kind]) || null;
}

/** The recorder for a recurring add-on kind, or null when nothing listens for it. */
export function addonRecorderFor(kind: string | undefined): AddonRecorder | null {
  return (kind && ADDON_RECORDERS[kind]) || null;
}

/** The refunder for an order a self-settled flow wrote, or null for a marketplace sale. */
export function orderRefunderFor(orderNumber: string | null | undefined): OrderRefunder | null {
  if (!orderNumber) return null;
  for (const [prefix, refunder] of Object.entries(ORDER_REFUNDERS)) {
    if (orderNumber.startsWith(prefix)) return refunder;
  }
  return null;
}
