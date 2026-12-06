import { oneOffSettlerFor } from '../../purchaseRegistry';
import { buildDatabase, type Db } from '../../../../infrastructure/database/connection';
import { reportCaughtError } from '../../../observability/caughtErrorReporter';
import type { Env } from '../../../../env';
import { ack, type WebhookHandler, type WebhookOutcome } from '../types';

/**
 * SETTLE A ONE-OFF PURCHASE THAT ARRIVED BY WEBHOOK.
 *
 * Every pay-once flow — a creation listing, a knowledge listing, a skill, a
 * workforce agent, a credit pack, a tenant's own invoice — reaches this handler
 * because the redirect back from the hosted page is the NORMAL way a payment is
 * recorded, and it cannot be the only way: a buyer who pays and then closes the
 * tab has been charged. WHO settles is the purchase registry's business
 * (dispatched by `purchaseKind`); this helper owns only the acknowledgement
 * contract, so it cannot drift between flows.
 *
 *   · INCOMPLETE METADATA is not an error: retrying cannot fix it, so it is
 *     acknowledged as unprocessed rather than 500'd into a retry loop.
 *   · A THROW IS ACKNOWLEDGED TOO. The common cause is that the redirect already
 *     recorded this purchase and the settlement is idempotently refusing the
 *     second arrival — success, not failure.
 *   · THE PROCESSOR IS ALWAYS TOLD "received".
 *
 * `complete` returns `null` when the event does not carry what it needs, and
 * otherwise whether the settlement actually applied.
 */
export async function settleOneOff(spec: {
  /** Names this settlement in the error record. */
  operation: string;
  /** Names it in the log line a human reads. */
  noun: string;
  env: Env;
  complete: (db: Db, env: Env) => Promise<boolean | null>;
}): Promise<WebhookOutcome> {
  try {
    const applied = await spec.complete(buildDatabase(spec.env), spec.env);
    if (applied === null) {
      console.warn(`[webhook] ${spec.noun} with incomplete metadata; ignoring`);
      return ack(false);
    }
    return ack(applied);
  } catch (err) {
    reportCaughtError(err, {
      source: 'application/billing/paymentWebhook/oneOffSettlement.ts',
      operation: spec.operation,
      level: 'warning',
      context: { logMessage: `[webhook] ${spec.noun} did not apply:`, details: err },
    });
    return ack(false);
  }
}

/**
 * A pay-once purchase — a credit pack, a workforce agent, a listing, a knowledge
 * listing, a tenant's own invoice (`invoice.paid` keeps its name for integration
 * triggers but settles the same way). Dispatched by `purchaseKind` to the
 * purchase registry, which re-reads the session from the processor; a kind with
 * no settler is settled only by its redirect and is acknowledged here.
 */
export const settleCheckout: WebhookHandler = async ({ event, env }) => {
  const settle = oneOffSettlerFor(event.purchaseKind);
  const checkoutSessionId = event.checkoutSessionId;
  if (!settle || !checkoutSessionId) return ack(false);
  return settleOneOff({
    operation: `checkout:${event.purchaseKind}`,
    noun: `${event.purchaseKind} purchase`,
    env,
    complete: (db, e) => settle(db, e, {
      checkoutSessionId,
      ...(event.tenantId ? { tenantId: event.tenantId } : {}),
      metadata: event.metadata ?? {},
    }),
  });
};
