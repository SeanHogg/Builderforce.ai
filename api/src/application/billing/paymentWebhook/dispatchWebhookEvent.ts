import { PAYMENT_WEBHOOK_HANDLERS } from './webhookEventRegistry';
import { ack, type WebhookHandler, type WebhookHandlerContext, type WebhookOutcome } from './types';

/**
 * Run the handlers registered for `ctx.event.type`, in order.
 *
 *   · EVERY handler runs (a second handler on `invoice.paid` is not starved by the
 *     first one having answered) — except after a FAILURE, which stops the chain so
 *     the processor's redelivery re-runs it from the start.
 *   · The ANSWER is the first outcome a handler returned; a handler returning
 *     `undefined` has no answer of its own. No outcome at all ⇒ `processed: true`.
 *   · An event type with no entry is acknowledged and ignored, never an error.
 *
 * `registry` is a parameter so the dispatcher is testable on its own; callers use
 * the default.
 */
export async function dispatchWebhookEvent(
  ctx: WebhookHandlerContext,
  registry: Readonly<Record<string, readonly WebhookHandler[]>> = PAYMENT_WEBHOOK_HANDLERS,
): Promise<WebhookOutcome> {
  const handlers = Object.prototype.hasOwnProperty.call(registry, ctx.event.type)
    ? registry[ctx.event.type]
    : undefined;
  if (!handlers || handlers.length === 0) return ack(false);

  let answer: WebhookOutcome | undefined;
  for (const handler of handlers) {
    const outcome = await handler(ctx);
    if (outcome?.kind === 'failure') return outcome;
    answer ??= outcome;
  }
  return answer ?? ack(true);
}
