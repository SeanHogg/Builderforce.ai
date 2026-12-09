import { describe, expect, it } from 'vitest';
import { PAYMENT_WEBHOOK_PATH, describeStripeWebhookEvents, ensureStripeWebhookEvents } from './ensureStripeWebhookEvents';
import { STRIPE_HANDLED_EVENT_TYPES, stripeWebhookEvent, type StripeEvent } from '../../../infrastructure/payment/stripeWebhookEvents';
import type { StripeWebhookEndpoint, StripeWebhookEndpointsPort } from '../../../infrastructure/payment/stripeWebhookEndpoints';

const ENV = { API_ORIGIN: 'https://api.example.test', STRIPE_SECRET_KEY: 'sk_test_x' };
const OURS = `https://api.example.test${PAYMENT_WEBHOOK_PATH}`;

function fakePort(endpoints: StripeWebhookEndpoint[]) {
  const writes: Array<{ id: string; events: readonly string[] }> = [];
  const port: StripeWebhookEndpointsPort = {
    list: async () => endpoints,
    setEnabledEvents: async (id, events) => { writes.push({ id, events }); },
  };
  return { port, writes };
}

const endpoint = (id: string, url: string, enabledEvents: string[]): StripeWebhookEndpoint => ({ id, url, enabledEvents });

describe('ensureStripeWebhookEvents', () => {
  it('adds the missing handled events and keeps what is already enabled', async () => {
    const { port, writes } = fakePort([endpoint('we_1', OURS, ['checkout.session.completed', 'invoice.paid'])]);
    const outcome = await ensureStripeWebhookEvents(ENV, { port });
    expect(outcome.status).toBe('updated');
    expect(outcome.added).toEqual(expect.arrayContaining(['charge.refunded', 'charge.dispute.closed']));
    expect(outcome.added).not.toContain('invoice.paid');
    expect(outcome.alreadyEnabled).toEqual(['checkout.session.completed', 'invoice.paid']);
    expect(writes).toHaveLength(1);
    expect(writes[0]!.id).toBe('we_1');
    expect(new Set(writes[0]!.events)).toEqual(new Set(STRIPE_HANDLED_EVENT_TYPES));
  });

  it('writes nothing when every handled event is already enabled', async () => {
    const { port, writes } = fakePort([endpoint('we_1', OURS, [...STRIPE_HANDLED_EVENT_TYPES])]);
    const outcome = await ensureStripeWebhookEvents(ENV, { port });
    expect(outcome).toMatchObject({ status: 'unchanged', endpointId: 'we_1', added: [] });
    expect(outcome.alreadyEnabled).toEqual([...STRIPE_HANDLED_EVENT_TYPES]);
    expect(writes).toEqual([]);
    expect(describeStripeWebhookEvents(outcome)).toBeNull();
  });

  it('treats a wildcard endpoint as complete', async () => {
    const { port, writes } = fakePort([endpoint('we_1', OURS, ['*'])]);
    expect((await ensureStripeWebhookEvents(ENV, { port })).status).toBe('unchanged');
    expect(writes).toEqual([]);
  });

  it('never removes an event someone enabled on purpose', async () => {
    const { port, writes } = fakePort([endpoint('we_1', `${OURS}/`, ['customer.created'])]);
    await ensureStripeWebhookEvents(ENV, { port });
    expect(writes[0]!.events).toContain('customer.created');
    expect(writes[0]!.events).toEqual(expect.arrayContaining([...STRIPE_HANDLED_EVENT_TYPES]));
  });

  it('refuses and changes nothing when no endpoint points at this API', async () => {
    const { port, writes } = fakePort([endpoint('we_9', 'https://other.example.test/api/webhooks/payment', [])]);
    const outcome = await ensureStripeWebhookEvents(ENV, { port });
    expect(outcome.status).toBe('no-endpoint');
    expect(writes).toEqual([]);
    expect(describeStripeWebhookEvents(outcome)).toContain(OURS);
  });

  it('refuses and changes nothing when several endpoints point at this API', async () => {
    const { port, writes } = fakePort([endpoint('we_1', OURS, []), endpoint('we_2', OURS, [])]);
    const outcome = await ensureStripeWebhookEvents(ENV, { port });
    expect(outcome).toMatchObject({ status: 'ambiguous', endpointIds: ['we_1', 'we_2'] });
    expect(writes).toEqual([]);
  });
});

describe('endpoint status', () => {
  it('regression: refuses with an explicit message and writes nothing when the endpoint is disabled', async () => {
    const { port, writes } = fakePort([{ ...endpoint('we_1', OURS, []), status: 'disabled' }]);
    const outcome = await ensureStripeWebhookEvents(ENV, { port });
    expect(outcome).toMatchObject({ status: 'disabled', endpointId: 'we_1' });
    expect(writes).toEqual([]);
    expect(describeStripeWebhookEvents(outcome)).toContain('disabled');
  });

  it('names the endpoint status in the summary of a write', async () => {
    const { port } = fakePort([{ ...endpoint('we_1', OURS, []), status: 'enabled' }]);
    expect(describeStripeWebhookEvents(await ensureStripeWebhookEvents(ENV, { port }))).toContain('status enabled');
  });
});

describe('the required event set', () => {
  it('regression: includes invoice.paid, charge.refunded and charge.dispute.closed', () => {
    expect(STRIPE_HANDLED_EVENT_TYPES).toEqual(expect.arrayContaining(['invoice.paid', 'charge.refunded', 'charge.dispute.closed']));
  });

  it('regression: equals the set the webhook handler dispatches on', async () => {
    // The list is the handler's own dispatch table; an unlisted type (even an Object.prototype name) is ignored.
    const unlisted: StripeEvent[] = [
      { type: 'customer.created', data: { object: {} } },
      { type: 'constructor', data: { object: {} } },
    ];
    for (const event of unlisted) expect(await stripeWebhookEvent(event, 'sk', async () => undefined)).toBeNull();
    expect([...STRIPE_HANDLED_EVENT_TYPES].sort()).toEqual([
      'charge.dispute.closed', 'charge.refunded', 'checkout.session.completed', 'customer.subscription.deleted',
      'customer.subscription.updated', 'invoice.paid', 'invoice.payment_failed', 'payment_method.detached',
      'setup_intent.setup_failed',
    ]);
  });
});
