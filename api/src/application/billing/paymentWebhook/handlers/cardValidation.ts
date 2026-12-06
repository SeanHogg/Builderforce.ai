import {
  markCardValidatedByCustomer,
  markCardValidationFailedByCustomer,
} from '../../../tenant/cardValidationService';
import { reportCaughtError } from '../../../observability/caughtErrorReporter';
import { ack, type WebhookHandler } from '../types';

const SOURCE = 'application/billing/paymentWebhook/cardValidation.ts';

/**
 * Card-validation events are NOT subscription state — they only stamp the
 * `card_validated_at` / `card_validation_status` columns that unlock PREMIUM
 * (any-paid-OpenRouter) model selection. Handled here rather than in
 * TenantService so the Tenant aggregate stays about plans/members.
 */
export const cardValidated: WebhookHandler = async ({ event, env, paymentProvider }) => {
  try {
    const outcome = await markCardValidatedByCustomer(env, event.externalCustomerId, {
      brand: event.paymentBrand ?? null,
      last4: event.paymentLast4 ?? null,
      paymentMethodId: event.paymentMethodId ?? null,
    }, {
      tenantId: event.tenantId,
      billingEmail: event.billingEmail ?? null,
    });

    // A REPLACE completes here: the new card is confirmed and already on the
    // row, so the displaced one can be detached with no gap in premium access.
    // Best-effort — a failed detach leaves an orphaned card at the processor,
    // which is far better than failing the webhook and having the whole
    // validation retried against an already-updated row.
    if (outcome.replacedPaymentMethodId) {
      try {
        await paymentProvider.detachCards({ paymentMethodId: outcome.replacedPaymentMethodId });
      } catch (detachErr) {
        reportCaughtError(detachErr, { source: SOURCE, operation: 'createWebhookRoutes', level: 'warning', context: { logMessage: '[webhook] replaced card detach failed (orphaned at provider):', details: detachErr } });
      }
    }
    return unknownCustomerAck(event.externalCustomerId, outcome.known);
  } catch (err) {
    return cardFailure(err);
  }
};

export const cardValidationFailed: WebhookHandler = async ({ event, env }) => {
  try {
    const known = await markCardValidationFailedByCustomer(env, event.externalCustomerId, event.tenantId);
    return unknownCustomerAck(event.externalCustomerId, known);
  } catch (err) {
    return cardFailure(err);
  }
};

function unknownCustomerAck(externalCustomerId: string, known: boolean) {
  if (!known) {
    console.warn(`[webhook] card event for unknown externalCustomerId: ${externalCustomerId}`);
  }
  return ack(known);
}

function cardFailure(cause: unknown) {
  return {
    kind: 'failure' as const,
    message: 'Processing failed',
    cause,
    operation: 'cardValidation',
    logMessage: '[webhook] card validation update failed:',
  };
}
