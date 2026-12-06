/**
 * The contract between the payment-webhook route, the dispatcher and the
 * per-event handlers.
 *
 * A handler is told WHAT happened (`event`) and given the collaborators it may
 * need (`ctx`); it answers with an {@link WebhookOutcome} or `undefined` ("I did
 * my part, I have nothing to say to the processor"). The route never sees a
 * handler: it receives one {@link WebhookReceipt} and translates it to HTTP.
 */

import type { Env } from '../../../env';
import type { DbHandle as Db } from '../../shared/dbHandle';
import type { TenantService } from '../../tenant/TenantService';
import type { PaymentProvider, WebhookEvent } from '../../../infrastructure/payment/PaymentProvider';

/** The slice of the payment provider the webhook flow uses — the application port. */
export type PaymentWebhookProvider = Pick<PaymentProvider, 'parseWebhook' | 'detachCards'>;

/** The slice of the tenant service the webhook flow uses. */
export type PaymentWebhookTenants = Pick<TenantService, 'handleWebhookEvent'>;

export interface WebhookHandlerContext {
  event: WebhookEvent;
  env: Env;
  /** The request's database handle (lazy: built on first use). */
  db: () => Db;
  paymentProvider: PaymentWebhookProvider;
  tenantService: PaymentWebhookTenants;
}

/** An acknowledgement the processor is told about. */
export interface WebhookJsonOutcome {
  kind: 'json';
  body: Record<string, unknown>;
}

/** A failure answered with 500 so the processor redelivers. */
export interface WebhookFailureOutcome {
  kind: 'failure';
  message: string;
  cause: unknown;
  /** Names the failure in the error record. */
  operation: string;
  /** The log line a human reads. */
  logMessage: string;
}

export type WebhookOutcome = WebhookJsonOutcome | WebhookFailureOutcome;

/** What the route receives: an outcome, or a rejected signature. */
export type WebhookReceipt = WebhookOutcome | { kind: 'invalid_signature' };

/** `undefined` means "no answer of my own"; the next handler (or the default ack) speaks. */
export type WebhookHandler = (ctx: WebhookHandlerContext) => Promise<WebhookOutcome | undefined>;

export type WebhookEventType = WebhookEvent['type'];

/** `{ received: true, processed }` — the shape every ordinary acknowledgement shares. */
export function ack(processed: boolean): WebhookJsonOutcome {
  return { kind: 'json', body: { received: true, processed } };
}
