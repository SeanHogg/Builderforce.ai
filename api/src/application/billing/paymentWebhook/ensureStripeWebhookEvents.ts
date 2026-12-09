/**
 * The `stripe-webhook-events` operation: make sure THIS API's Stripe webhook endpoint has every
 * event type the webhook handler acts on enabled (`invoice.paid`, `charge.refunded`,
 * `charge.dispute.closed`, ...), so nobody has to tick them in the Stripe console.
 *
 * The required set is `STRIPE_HANDLED_EVENT_TYPES`, the keys of the handler's own dispatch table,
 * so the registration and the handler cannot drift. The write is the UNION of what is enabled and
 * what is required: an event somebody enabled on purpose is never removed. Nothing missing means
 * no write. Zero or several endpoints pointing at our route means we cannot know which to change,
 * so nothing is changed and the outcome says why.
 */
import { resolveApiOrigin, type Env } from '../../../env';
import { STRIPE_HANDLED_EVENT_TYPES } from '../../../infrastructure/payment/stripeWebhookEvents';
import { createStripeWebhookEndpoints, type StripeWebhookEndpointsPort } from '../../../infrastructure/payment/stripeWebhookEndpoints';

/** The route the payment webhook is mounted on (`webhookRoutes.ts`), appended to the API origin. */
export const PAYMENT_WEBHOOK_PATH = '/api/webhooks/payment';

export type StripeWebhookEventsOutcome =
  | { status: 'updated' | 'unchanged'; endpointId: string; added: string[]; alreadyEnabled: string[]; endpointStatus?: string }
  | { status: 'disabled'; endpointId: string; added: []; alreadyEnabled: [] }
  | { status: 'no-endpoint'; expectedUrl: string; added: []; alreadyEnabled: [] }
  | { status: 'ambiguous'; expectedUrl: string; endpointIds: string[]; added: []; alreadyEnabled: [] };

/** An endpoint url without its query, fragment and trailing slash, lower-cased for comparison. */
function normalizeUrl(url: string): string {
  return url.trim().replace(/[?#].*$/, '').replace(/\/+$/, '').toLowerCase();
}

export async function ensureStripeWebhookEvents(
  env: Pick<Env, 'API_ORIGIN' | 'APP_URL' | 'STRIPE_SECRET_KEY'>,
  deps: { port?: StripeWebhookEndpointsPort; required?: readonly string[] } = {},
): Promise<StripeWebhookEventsOutcome> {
  const port = deps.port ?? createStripeWebhookEndpoints(env.STRIPE_SECRET_KEY ?? '');
  const required = deps.required ?? STRIPE_HANDLED_EVENT_TYPES;
  const expectedUrl = `${resolveApiOrigin(env)}${PAYMENT_WEBHOOK_PATH}`;

  const matches = (await port.list()).filter((e) => normalizeUrl(e.url) === normalizeUrl(expectedUrl));
  if (matches.length === 0) return { status: 'no-endpoint', expectedUrl, added: [], alreadyEnabled: [] };
  if (matches.length > 1) return { status: 'ambiguous', expectedUrl, endpointIds: matches.map((e) => e.id), added: [], alreadyEnabled: [] };

  const endpoint = matches[0]!;
  // A disabled endpoint delivers nothing: widening its event list would look like a fix and change nothing.
  if (endpoint.status === 'disabled') return { status: 'disabled', endpointId: endpoint.id, added: [], alreadyEnabled: [] };
  const current = new Set(endpoint.enabledEvents);
  // `*` already delivers every event type.
  const everything = current.has('*');
  const alreadyEnabled = required.filter((t) => everything || current.has(t));
  const added = required.filter((t) => !everything && !current.has(t));
  const endpointStatus = endpoint.status;
  if (added.length === 0) return { status: 'unchanged', endpointId: endpoint.id, added, alreadyEnabled, endpointStatus };

  await port.setEnabledEvents(endpoint.id, [...endpoint.enabledEvents, ...added]);
  return { status: 'updated', endpointId: endpoint.id, added, alreadyEnabled, endpointStatus };
}

/** The operator-facing one-liner, or null when nothing needed doing. */
export function describeStripeWebhookEvents(outcome: StripeWebhookEventsOutcome): string | null {
  switch (outcome.status) {
    case 'updated': return `endpoint ${outcome.endpointId} (status ${outcome.endpointStatus ?? 'unknown'}): enabled ${outcome.added.join(', ')} (${outcome.alreadyEnabled.length} already enabled)`;
    case 'unchanged': return null;
    case 'disabled': return `endpoint ${outcome.endpointId} is disabled in Stripe, so it delivers nothing; nothing changed (re-enable it in the Stripe dashboard first)`;
    case 'no-endpoint': return `no Stripe webhook endpoint points at ${outcome.expectedUrl}; nothing changed`;
    case 'ambiguous': return `${outcome.endpointIds.length} Stripe webhook endpoints (${outcome.endpointIds.join(', ')}) point at ${outcome.expectedUrl}; nothing changed`;
  }
}
