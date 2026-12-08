import { afterEach, describe, expect, it, vi } from 'vitest';
import { fetchStripeCard, stripeWebhookEvent, type StripeEvent } from './stripeWebhookEvents';

const noCard = async () => undefined;
const event = (type: string, object: Record<string, unknown>): StripeEvent => ({ type, data: { object } });

describe('stripeWebhookEvent', () => {
  it('ignores an event type it does not handle', async () => {
    expect(await stripeWebhookEvent(event('customer.created', {}), 'sk', noCard)).toBeNull();
  });

  it('maps a plain subscription deletion to subscription.cancelled', async () => {
    const out = await stripeWebhookEvent(event('customer.subscription.deleted', { id: 'sub_1', customer: 'cus_1' }), 'sk', noCard);
    expect(out).toMatchObject({ type: 'subscription.cancelled', externalCustomerId: 'cus_1', externalSubscriptionId: 'sub_1' });
  });

  it('keeps an extension plan deletion off the workspace plan', async () => {
    const out = await stripeWebhookEvent(
      event('customer.subscription.deleted', { id: 'sub_1', customer: 'cus_1', metadata: { purchaseKind: 'extension_plan' } }), 'sk', noCard);
    expect(out).toMatchObject({ type: 'extension.subscription.cancelled', purchaseKind: 'extension_plan' });
  });

  it('acknowledges a subscription status with no verdict', async () => {
    const out = await stripeWebhookEvent(event('customer.subscription.updated', { id: 'sub_1', customer: 'cus_1', status: 'incomplete' }), 'sk', noCard);
    expect(out).toBeNull();
  });

  it('maps a past_due add-on subscription to addon.past_due', async () => {
    const out = await stripeWebhookEvent(
      event('customer.subscription.updated', { id: 'sub_1', customer: 'cus_1', status: 'past_due', metadata: { purchaseKind: 'spawn' } }), 'sk', noCard);
    expect(out).toMatchObject({ type: 'addon.past_due', purchaseKind: 'spawn' });
  });

  it('ignores a detach event with no customer', async () => {
    expect(await stripeWebhookEvent(event('payment_method.detached', {}), 'sk', noCard)).toBeNull();
    expect(await stripeWebhookEvent(event('payment_method.detached', { customer: 'cus_1' }), 'sk', noCard))
      .toMatchObject({ type: 'card.validation_failed', externalCustomerId: 'cus_1' });
  });

  it('reads the card through the supplied reader on a setup-mode checkout', async () => {
    const reader = vi.fn(async () => ({ brand: 'visa', last4: '4242', id: 'pm_1' }));
    const out = await stripeWebhookEvent(
      event('checkout.session.completed', { mode: 'setup', setup_intent: 'seti_1', customer: 'cus_1', customer_email: 'a@b.co' }), 'sk', reader);
    expect(reader).toHaveBeenCalledWith('https://api.stripe.com/v1/setup_intents/seti_1?expand[]=payment_method');
    expect(out).toMatchObject({ type: 'card.validated', paymentBrand: 'visa', paymentLast4: '4242', paymentMethodId: 'pm_1', billingEmail: 'a@b.co' });
  });
});

describe('fetchStripeCard', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('regression: a failed lookup resolves to undefined rather than failing the webhook', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('{}', { status: 500 })));
    expect(await fetchStripeCard('sk', 'https://api.stripe.com/v1/setup_intents/x')).toBeUndefined();
  });

  it('reads brand, last4 and id off an expanded payment method', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({
      payment_method: { id: 'pm_9', card: { brand: 'mastercard', last4: '1111' } },
    }), { status: 200 })));
    expect(await fetchStripeCard('sk', 'https://api.stripe.com/v1/setup_intents/x'))
      .toEqual({ brand: 'mastercard', last4: '1111', id: 'pm_9' });
  });
});
