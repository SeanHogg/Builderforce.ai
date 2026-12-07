import { purchaseReverserFor } from '../../purchaseRegistry';
import { buildDatabase } from '../../../../infrastructure/database/connection';
import { ack, type WebhookHandler } from '../types';

/**
 * MONEY WENT BACK (a full or partial refund / a lost dispute) on a pay-once purchase. Dispatched by
 * `purchaseKind` to the registry's reverser, which takes back what the flow
 * granted. Unlike a settlement there is no redirect leg to fall back on, so a
 * failure answers 500 and the processor redelivers; reversers are idempotent.
 */
export const reversePurchase: WebhookHandler = async ({ event, env }) => {
  const reverse = purchaseReverserFor(event.purchaseKind);
  if (!reverse) return ack(false);
  try {
    const processed = await reverse(buildDatabase(env), env, {
      metadata: event.metadata ?? {},
      paymentRef: event.paymentRef,
      ...(event.refundProgress ? { refundProgress: event.refundProgress } : {}),
    });
    return ack(processed ?? false);
  } catch (err) {
    return {
      kind: 'failure',
      message: 'Processing failed',
      cause: err,
      operation: `reversal:${event.purchaseKind}`,
      logMessage: '[webhook] purchase reversal failed:',
    };
  }
};
