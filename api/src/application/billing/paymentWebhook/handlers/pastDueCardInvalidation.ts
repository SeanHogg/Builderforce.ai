import { markCardValidationFailedByCustomer } from '../../../tenant/cardValidationService';
import { reportCaughtError } from '../../../observability/caughtErrorReporter';
import type { WebhookHandler } from '../types';

/**
 * A DECLINED CHARGE INVALIDATES THE CARD CLAIM.
 *
 * `subscription.past_due` means the card on file was actually charged and
 * actually declined — the strongest evidence there is that a stored "validated"
 * is no longer true. The plan transition is a separate handler that runs after
 * this one: a past-due tenant losing its plan and losing its PREMIUM unlock are
 * two consequences.
 *
 * Best-effort — a failure to clear must not fail the webhook, because the plan
 * transition matters more and the staleness window (`CARD_VALIDATION_MAX_AGE_MS`)
 * is the backstop for anything this misses. Gives no answer of its own.
 */
export const invalidateCardOnPastDue: WebhookHandler = async ({ event, env }) => {
  if (!event.externalCustomerId) return undefined;
  await markCardValidationFailedByCustomer(env, event.externalCustomerId, event.tenantId)
    .catch((err) => {
      reportCaughtError(err, { source: 'application/billing/paymentWebhook/pastDueCardInvalidation.ts', operation: 'pastDueCardInvalidation', level: 'warning' });
      return false;
    });
  return undefined;
};
