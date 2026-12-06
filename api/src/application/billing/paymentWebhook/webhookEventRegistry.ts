/**
 * THE PAYMENT-WEBHOOK EVENT REGISTRY — DATA, not a branch chain.
 *
 * `eventType → handlers`. The dispatcher (`dispatchWebhookEvent.ts`) runs the
 * handlers of an event's entry in order. Adding behaviour for an event is ONE
 * more element in its array (e.g. a credit grant after `invoice.paid`'s
 * settlement); a new event type is one new key. No route, no if-chain.
 *
 * Every `WebhookEvent['type']` has an entry (the `Record` type enforces it), so a
 * new normalised event type fails to compile until someone decides who handles it.
 */

import type { WebhookEventType, WebhookHandler } from './types';
import { cardValidated, cardValidationFailed } from './handlers/cardValidation';
import { extensionActivated, extensionCancelled, extensionPastDue } from './handlers/extensionSubscription';
import { settleCheckout } from './handlers/oneOffSettlement';
import { invalidateCardOnPastDue } from './handlers/pastDueCardInvalidation';
import { applyPlanOrAddon } from './handlers/planAndAddon';
import { grantPlanCreditsHandler } from './handlers/planCreditGrant';
import { reversePurchase } from './handlers/purchaseReversal';

export const PAYMENT_WEBHOOK_HANDLERS: Readonly<Record<WebhookEventType, readonly WebhookHandler[]>> = {
  'subscription.activated': [applyPlanOrAddon],
  'subscription.renewed': [applyPlanOrAddon],
  'subscription.cancelled': [applyPlanOrAddon],
  // The card claim is invalidated FIRST; the plan transition still happens after.
  'subscription.past_due': [invalidateCardOnPastDue, applyPlanOrAddon],
  'payment.succeeded': [applyPlanOrAddon],
  'payment.failed': [applyPlanOrAddon],
  'addon.activated': [applyPlanOrAddon],
  'addon.past_due': [applyPlanOrAddon],
  'addon.cancelled': [applyPlanOrAddon],
  'card.validated': [cardValidated],
  'card.validation_failed': [cardValidationFailed],
  'extension.subscription.activated': [extensionActivated],
  'extension.subscription.past_due': [extensionPastDue],
  'extension.subscription.cancelled': [extensionCancelled],
  // A tenant's own invoice settles like a checkout; further handlers (credit grant) append here.
  'invoice.paid': [settleCheckout],
  'checkout.completed': [settleCheckout],
  'purchase.reversed': [reversePurchase],
  // A paid plan period grants its AI-credit allowance (expires at period end; idempotent on the invoice).
  'subscription.invoice_paid': [grantPlanCreditsHandler],
};
