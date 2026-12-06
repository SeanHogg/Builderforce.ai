import { setSubscriptionState } from '../../../developer/extensionBilling';
import { reportCaughtError } from '../../../observability/caughtErrorReporter';
import type { WebhookHandler } from '../types';

type ExtensionState = 'active' | 'past_due' | 'cancelled';

/**
 * A MARKETPLACE EXTENSION's subscription changed (PRD 24 §5.4).
 *
 * Addressed by the PROCESSOR's subscription id, which is what the install
 * stored — a workspace can run several paid extensions under one Stripe
 * customer, so the customer cannot identify which one this is about.
 *
 * `past_due` deliberately does NOT stop the extension working; what ends the
 * relationship is a cancellation.
 *
 * A `matched` of 0 is a normal outcome and not an error — the subscription
 * belongs to something that is not an extension install (or to one already
 * removed), and the event is acknowledged either way. A webhook that 500s is a
 * webhook the processor retries forever.
 */
function extensionHandler(state: ExtensionState): WebhookHandler {
  return async ({ event, env, db }) => {
    try {
      const matched = await setSubscriptionState(db(), env, {
        subscriptionRef: event.externalSubscriptionId,
        state,
      });
      return { kind: 'json', body: { received: true, matched } };
    } catch (error) {
      reportCaughtError(error, {
        source: 'application/billing/paymentWebhook/extensionSubscription.ts',
        operation: `extensionSubscription:${state}`,
      });
      return { kind: 'json', body: { received: true, matched: 0 } };
    }
  };
}

export const extensionActivated = extensionHandler('active');
export const extensionPastDue = extensionHandler('past_due');
export const extensionCancelled = extensionHandler('cancelled');
