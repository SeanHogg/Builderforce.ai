import { afterEach, describe, expect, it, vi } from 'vitest';
import { chargeSavedCard, fetchSavedCard } from './stripeOffSession';

afterEach(() => vi.unstubAllGlobals());

const input = {
  card: { customerId: 'cus_1', paymentMethodId: 'pm_1' }, amountCents: 2_000, currency: 'USD',
  description: 'reload', metadata: { tenantId: '7' }, idempotencyKey: 'api-reload:7:2026-12:1',
};
const stub = (status: number, body: unknown) => {
  const fetchMock = vi.fn(async () => new Response(JSON.stringify(body), { status }));
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
};

describe('chargeSavedCard', () => {
  it('confirms an off-session PaymentIntent on the saved pair under the idempotency key', async () => {
    const fetchMock = stub(200, { id: 'pi_1', status: 'succeeded' });
    expect(await chargeSavedCard('sk', input)).toEqual({ status: 'succeeded', paymentIntentId: 'pi_1' });
    const [, init] = fetchMock.mock.calls[0] as unknown as [string, { headers: Record<string, string>; body: string }];
    expect(init.headers['Idempotency-Key']).toBe('api-reload:7:2026-12:1');
    const body = new URLSearchParams(init.body);
    expect(body.get('off_session')).toBe('true');
    expect(body.get('confirm')).toBe('true');
    expect(body.get('customer')).toBe('cus_1');
    expect(body.get('payment_method')).toBe('pm_1');
    expect(body.get('metadata[tenantId]')).toBe('7');
  });

  it('answers a 402 card error as a decline, and a card needing the owner as a decline too', async () => {
    stub(402, { error: { code: 'card_declined', message: 'Your card was declined.' } });
    expect(await chargeSavedCard('sk', input)).toEqual({ status: 'declined', reason: 'card_declined' });
    stub(200, { id: 'pi_2', status: 'requires_action' });
    expect(await chargeSavedCard('sk', input)).toEqual({ status: 'declined', reason: 'requires_action' });
  });

  it('THROWS on any other failure so a processor outage never switches auto-reload off', async () => {
    stub(500, { error: { message: 'Stripe is down' } });
    await expect(chargeSavedCard('sk', input)).rejects.toThrow(/Stripe is down/);
  });
});

describe('fetchSavedCard', () => {
  it('reads the customer and payment method a payment used, or null when it kept none', async () => {
    stub(200, { customer: 'cus_1', payment_method: 'pm_1' });
    expect(await fetchSavedCard('sk', 'pi_1')).toEqual({ customerId: 'cus_1', paymentMethodId: 'pm_1' });
    stub(200, { customer: null, payment_method: 'pm_1' });
    expect(await fetchSavedCard('sk', 'pi_1')).toBeNull();
  });
});
