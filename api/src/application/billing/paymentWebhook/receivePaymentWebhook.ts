import { WebhookUpstreamError } from '../../../infrastructure/payment/PaymentProvider';
import { reportCaughtError } from '../../observability/caughtErrorReporter';
import { fireEventTriggers } from '../../workflow/eventTriggers';
import type { Env } from '../../../env';
import type { DbHandle } from '../../shared/dbHandle';
import { dispatchWebhookEvent } from './dispatchWebhookEvent';
import { ack, type PaymentWebhookProvider, type PaymentWebhookTenants, type WebhookReceipt } from './types';

const SOURCE = 'application/billing/paymentWebhook/receivePaymentWebhook.ts';

export interface ReceivePaymentWebhookInput {
  rawBody: string;
  signatureHeader: string;
  env: Env;
  /** The request's database handle (lazy). */
  db: () => DbHandle;
}

/**
 * The application port of `POST /api/webhooks/payment`: verify, fan out to
 * workflow `integration` triggers, dispatch through the event registry.
 */
export interface PaymentWebhookPort {
  receive(input: ReceivePaymentWebhookInput): Promise<WebhookReceipt>;
}

export function createPaymentWebhookPort(deps: {
  paymentProvider: PaymentWebhookProvider;
  tenantService: PaymentWebhookTenants;
}): PaymentWebhookPort {
  return {
    async receive({ rawBody, signatureHeader, env, db }) {
      let event;
      try {
        event = await deps.paymentProvider.parseWebhook(rawBody, signatureHeader);
      } catch (err) {
        // A verified event whose follow-up lookup at the processor failed is OUR/their outage, not a
        // forged request: 500 so the processor redelivers (and the alert says what happened).
        if (err instanceof WebhookUpstreamError) {
          return { kind: 'failure', message: 'Webhook lookup failed', cause: err, operation: 'parseWebhookUpstream', logMessage: '[webhook] upstream lookup failed:' };
        }
        reportCaughtError(err, { source: SOURCE, operation: 'createWebhookRoutes', context: { logMessage: '[webhook] signature verification failed:', details: err } });
        return { kind: 'invalid_signature' };
      }

      // Provider returned null — unhandled event type, acknowledge without processing.
      if (!event) return ack(false);

      // An `integration` workflow trigger fires on ANY verified provider event that
      // names a tenant (the palette's own example is `invoice.paid`). Fired before the
      // per-type handlers, best-effort, so a subscriber's workflow can never delay or
      // fail the provider's delivery. `processed` still reflects OUR handling.
      if (event.tenantId) {
        await fireEventTriggers(db(), {
          tenantId: event.tenantId,
          env,
          eventType: 'integration',
          payload: { provider: 'payment', event: event.type, externalCustomerId: event.externalCustomerId ?? null, billingEmail: event.billingEmail ?? null },
          match: { integrationEvent: event.type },
        }).catch(() => undefined);
      }

      return dispatchWebhookEvent({ event, env, db, paymentProvider: deps.paymentProvider, tenantService: deps.tenantService });
    },
  };
}
