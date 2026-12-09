/**
 * Stripe webhook endpoints (`/v1/webhook_endpoints`): read the registered endpoints and widen the
 * event list of one. The adapter behind the `stripe-webhook-events` operation's port, so the
 * use case stays testable with a fake and this file is the only place that spells the URLs.
 */
import { derivedIdempotencyKey, stripeGet, stripePost } from './stripeHttp';

const ENDPOINTS_URL = 'https://api.stripe.com/v1/webhook_endpoints';
const PAGE_SIZE = 100;

export interface StripeWebhookEndpoint {
  id: string;
  url: string;
  enabledEvents: readonly string[];
  /** Stripe's endpoint status (`enabled` | `disabled`); absent when the API did not say. */
  status?: string;
}

/** What the operation needs from Stripe's webhook-endpoint API. */
export interface StripeWebhookEndpointsPort {
  list(): Promise<StripeWebhookEndpoint[]>;
  /** Replace the endpoint's `enabled_events` with exactly these. */
  setEnabledEvents(endpointId: string, events: readonly string[]): Promise<void>;
}

interface StripeEndpointJson { id: string; url: string; enabled_events?: string[]; status?: string }
interface StripeEndpointList { data: StripeEndpointJson[]; has_more?: boolean }

export function createStripeWebhookEndpoints(secretKey: string): StripeWebhookEndpointsPort {
  return {
    async list() {
      const endpoints: StripeWebhookEndpoint[] = [];
      let after: string | undefined;
      for (;;) {
        const url = `${ENDPOINTS_URL}?limit=${PAGE_SIZE}${after ? `&starting_after=${encodeURIComponent(after)}` : ''}`;
        const page = await stripeGet<StripeEndpointList>(secretKey, url, 'Stripe webhook endpoint list failed');
        if (!page) break;
        for (const e of page.data) endpoints.push({ id: e.id, url: e.url, enabledEvents: e.enabled_events ?? [], status: e.status });
        const last = page.data[page.data.length - 1];
        if (!page.has_more || !last) break;
        after = last.id;
      }
      return endpoints;
    },
    async setEnabledEvents(endpointId, events) {
      const sorted = [...new Set(events)].sort();
      const params = new URLSearchParams();
      for (const event of sorted) params.append('enabled_events[]', event);
      // Hourly bucket: Stripe remembers a key for 24h, so without it a retry after someone edited the
      // endpoint in the console would replay the OLD response instead of writing.
      const key = await derivedIdempotencyKey('webhook-endpoint-events', `${endpointId}:${sorted.join(',')}`, { hourly: true });
      const updated = await stripePost<StripeEndpointJson>(secretKey, `${ENDPOINTS_URL}/${encodeURIComponent(endpointId)}`, params, 'Stripe webhook endpoint update failed', key);
      const applied = [...new Set(updated.enabled_events ?? [])].sort();
      if (applied.length !== sorted.length || applied.some((event, i) => event !== sorted[i])) {
        throw new Error(`Stripe webhook endpoint ${endpointId} enabled_events differ from the request (sent ${sorted.join(',')}; now ${applied.join(',')})`);
      }
    },
  };
}
