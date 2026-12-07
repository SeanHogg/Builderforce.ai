import { afterEach, describe, expect, it, vi } from 'vitest';
import { StripeProvider } from './StripeProvider';
import { buildPaymentProvider, PaymentNotConfiguredError } from './index';
import { WebhookUpstreamError } from './PaymentProvider';
import type { Env } from '../../env';

const WEBHOOK_SECRET = 'whsec_test_secret';

function makeProvider(): StripeProvider {
  return new StripeProvider({
    secretKey: 'sk_test_key',
    webhookSecret: WEBHOOK_SECRET,
    priceProMonthly: 'price_pro_monthly',
    priceProYearly: 'price_pro_yearly',
    priceTeamsMonthly: 'price_teams_monthly',
    priceTeamsYearly: 'price_teams_yearly',
  });
}

function makeProviderWithoutPrices(): StripeProvider {
  return new StripeProvider({
    secretKey: 'sk_test_key',
    webhookSecret: WEBHOOK_SECRET,
    priceProMonthly: '',
    priceProYearly: '   ',
    priceTeamsMonthly: '',
    priceTeamsYearly: '',
  });
}

/** Build a genuine `t=<ts>,v1=<hmac>` header the way Stripe signs webhooks. */
async function sign(
  body: string,
  { secret = WEBHOOK_SECRET, ts = Math.floor(Date.now() / 1000), extraV1 }: { secret?: string; ts?: number; extraV1?: string } = {},
): Promise<string> {
  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  const mac = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(`${ts}.${body}`));
  const hex = Array.from(new Uint8Array(mac)).map((b) => b.toString(16).padStart(2, '0')).join('');
  return extraV1 ? `t=${ts},v1=${extraV1},v1=${hex}` : `t=${ts},v1=${hex}`;
}

function subscriptionUpdated(status: string): string {
  return JSON.stringify({
    type: 'customer.subscription.updated',
    data: { object: { id: 'sub_123', customer: 'cus_123', status, metadata: {} } },
  });
}

/** Stub `fetch` so the provider's card lookup resolves without a network call. */
function stubCardFetch(body: unknown, ok = true): void {
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => new Response(JSON.stringify(body), { status: ok ? 200 : 500 })),
  );
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('buildPaymentProvider — unconfigured', () => {
  // Regression: this factory runs at Worker boot for every request. It used to throw
  // when secrets were missing, which would 500 the entire API rather than just billing.
  it('builds without throwing when no Stripe secrets are set', () => {
    expect(() => buildPaymentProvider({} as Env)).not.toThrow();
  });

  // Regression: the deleted ManualProvider activated a paid plan with no charge, so an
  // unconfigured deploy gave Teams away to anyone who typed a card brand into a form.
  // Unconfigured must now FAIL, never silently succeed.
  it('refuses to create a checkout session instead of activating for free', async () => {
    const provider = buildPaymentProvider({} as Env);
    await expect(provider.createCheckoutSession({
      tenantId: 1,
      billingCycle: 'monthly' as never,
      billingEmail: 'a@example.com',
      successUrl: 'https://x/ok',
      cancelUrl: 'https://x/no',
    })).rejects.toBeInstanceOf(PaymentNotConfiguredError);
  });

  it('refuses to start a card validation session', async () => {
    const provider = buildPaymentProvider({} as Env);
    await expect(provider.createCardValidationSession({
      tenantId: 1,
      billingEmail: 'a@example.com',
      successUrl: 'https://x/ok',
      cancelUrl: 'https://x/no',
    })).rejects.toBeInstanceOf(PaymentNotConfiguredError);
  });

  it('refuses to parse a webhook without a signing secret', async () => {
    const provider = buildPaymentProvider({ STRIPE_SECRET_KEY: 'sk_test' } as Env);
    await expect(provider.parseWebhook('{}', 't=1,v1=abc')).rejects.toBeInstanceOf(PaymentNotConfiguredError);
  });
});

describe('createCheckoutSession — published-price fallback', () => {
  it.each([
    ['pro', 'monthly', 2900, 1, 'month'],
    ['pro', 'yearly', 29000, 1, 'year'],
    ['teams', 'monthly', 2000, 5, 'month'],
    ['teams', 'yearly', 19200, 8, 'year'],
  ] as const)('creates inline recurring pricing for %s %s when no Stripe Price ID exists', async (targetPlan, billingCycle, unitAmountCents, seats, interval) => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({
      id: 'cs_inline', url: 'https://checkout.stripe.test/inline', customer: null,
    }), { status: 200 })));

    await makeProviderWithoutPrices().createCheckoutSession({
      tenantId: 7,
      targetPlan: targetPlan as never,
      billingCycle: billingCycle as never,
      billingEmail: 'billing@example.com',
      currency: 'USD',
      unitAmountCents,
      productName: `Builderforce.ai ${targetPlan}`,
      seats,
      successUrl: 'https://builderforce.ai/pricing?success=1',
      cancelUrl: 'https://builderforce.ai/pricing?cancelled=1',
    });

    const [, init] = vi.mocked(fetch).mock.calls[0]!;
    const body = new URLSearchParams(String(init?.body));
    expect(body.has('line_items[0][price]')).toBe(false);
    expect(body.get('line_items[0][price_data][currency]')).toBe('usd');
    expect(body.get('line_items[0][price_data][unit_amount]')).toBe(String(unitAmountCents));
    expect(body.get('line_items[0][price_data][recurring][interval]')).toBe(interval);
    expect(body.get('line_items[0][quantity]')).toBe(String(seats));
  });

  it('still prefers a configured reusable Stripe Price ID', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({
      id: 'cs_price', url: 'https://checkout.stripe.test/price', customer: null,
    }), { status: 200 })));

    await makeProvider().createCheckoutSession({
      tenantId: 7,
      targetPlan: 'pro' as never,
      billingCycle: 'monthly' as never,
      billingEmail: 'billing@example.com',
      currency: 'USD',
      unitAmountCents: 2900,
      productName: 'Builderforce.ai Pro',
      successUrl: 'https://builderforce.ai/pricing?success=1',
      cancelUrl: 'https://builderforce.ai/pricing?cancelled=1',
    });

    const [, init] = vi.mocked(fetch).mock.calls[0]!;
    const body = new URLSearchParams(String(init?.body));
    expect(body.get('line_items[0][price]')).toBe('price_pro_monthly');
    expect(body.has('line_items[0][price_data][unit_amount]')).toBe(false);
  });
});

describe('createCheckoutSession — discount', () => {
  it('creates a duration-limited coupon and attaches signed redemption metadata', async () => {
    vi.stubGlobal('fetch', vi.fn(async (input: string | URL | Request) => {
      const url = String(input);
      if (url.endsWith('/coupons')) return new Response(JSON.stringify({ id: 'coupon' }), { status: 200 });
      return new Response(JSON.stringify({ id: 'cs_discount', url: 'https://checkout.stripe.test/discount', customer: null }), { status: 200 });
    }));

    await makeProvider().createCheckoutSession({
      tenantId: 7,
      targetPlan: 'pro' as never,
      billingCycle: 'yearly' as never,
      billingEmail: 'billing@example.com',
      successUrl: 'https://builderforce.ai/pricing?success=1',
      cancelUrl: 'https://builderforce.ai/pricing?cancelled=1',
      discount: {
        id: '11111111-2222-3333-4444-555555555555',
        code: 'ANNUAL50',
        percentOff: 50,
        durationYears: 1,
        redemptionId: 'redemption-1',
      },
      salesReferralId: 'referral-1',
    });

    expect(fetch).toHaveBeenCalledTimes(2);
    const [, couponInit] = vi.mocked(fetch).mock.calls[0]!;
    const coupon = new URLSearchParams(String(couponInit?.body));
    expect(coupon.get('percent_off')).toBe('50');
    expect(coupon.get('duration')).toBe('repeating');
    expect(coupon.get('duration_in_months')).toBe('12');

    const [, checkoutInit] = vi.mocked(fetch).mock.calls[1]!;
    const checkout = new URLSearchParams(String(checkoutInit?.body));
    expect(checkout.get('discounts[0][coupon]')).toBe('bf_11111111222233334444555555555555_50_12');
    expect(checkout.get('metadata[discountRedemptionId]')).toBe('redemption-1');
    expect(checkout.get('subscription_data[metadata][discountCode]')).toBe('ANNUAL50');
    expect(checkout.get('metadata[salesReferralId]')).toBe('referral-1');
    expect(checkout.get('subscription_data[metadata][salesReferralId]')).toBe('referral-1');
  });
});

describe('Business Phone checkout', () => {
  it('charges activation once, service monthly, and signs the consolidated cart metadata', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ id: 'cs_phone', url: 'https://checkout.stripe.test/phone', customer: null }), { status: 200 })));
    await makeProvider().createBusinessPhoneCheckoutSession({ tenantId: 7, cartId: 'cart-7', billingEmail: 'billing@example.com', currency: 'USD', activationCents: 1995, monthlyCents: 995, successUrl: 'https://builderforce.ai/crm/phone?purchase=success', cancelUrl: 'https://builderforce.ai/pricing?phone=cancelled' });
    const [, init] = vi.mocked(fetch).mock.calls[0]!;
    const body = new URLSearchParams(String(init?.body));
    expect(body.get('line_items[0][price_data][unit_amount]')).toBe('1995');
    expect(body.get('line_items[0][price_data][recurring][interval]')).toBeNull();
    expect(body.get('line_items[1][price_data][unit_amount]')).toBe('995');
    expect(body.get('line_items[1][price_data][recurring][interval]')).toBe('month');
    expect(body.get('metadata[purchaseKind]')).toBe('business_phone');
    expect(body.get('metadata[cartId]')).toBe('cart-7');
  });

  it('normalizes checkout completion as an add-on event, not a base-plan activation', async () => {
    const payload = JSON.stringify({ type: 'checkout.session.completed', data: { object: { mode: 'subscription', customer: 'cus_phone', subscription: 'sub_phone', customer_email: 'billing@example.com', metadata: { tenantId: '7', purchaseKind: 'business_phone', cartId: 'cart-7', activationCents: '1995', monthlyCents: '995' } } } });
    const event = await makeProvider().parseWebhook(payload, await sign(payload));
    expect(event).toMatchObject({ type: 'addon.activated', purchaseKind: 'business_phone', tenantId: 7, cartId: 'cart-7', activationCents: 1995, monthlyCents: 995 });
  });
});

describe('Marketplace listing checkout', () => {
  it('bills the listing unit price times quantity and stamps purchaseKind', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ id: 'cs_mp', url: 'https://checkout.stripe.test/mp' }), { status: 200 })));
    await makeProvider().createMarketplaceListingCheckoutSession({
      amountCents: 2500,
      currency: 'USD',
      productName: 'Onboarding board',
      quantity: 3,
      billingEmail: 'buyer@example.com',
      successUrl: 'https://app.example.com/shop?checkout={CHECKOUT_SESSION_ID}',
      cancelUrl: 'https://app.example.com/shop?checkout=cancelled',
      metadata: { listingId: 'li_1', listingSlug: 'onboarding', buyerRef: 'u-b', buyerTenantId: '7', tenantId: '7' },
      idempotencyKey: 'mp-checkout:li_1:u-b:3',
    });
    const [, init] = vi.mocked(fetch).mock.calls[0]!;
    const body = new URLSearchParams(String(init?.body));
    expect(body.get('mode')).toBe('payment');
    expect(body.get('line_items[0][quantity]')).toBe('3');
    expect(body.get('line_items[0][price_data][unit_amount]')).toBe('2500');
    expect(body.get('metadata[purchaseKind]')).toBe('marketplace_listing');
    expect(body.get('metadata[quantity]')).toBe('3');
    expect(body.get('metadata[tenantId]')).toBe('7');
    expect(body.get('payment_intent_data[metadata][purchaseKind]')).toBe('marketplace_listing');
  });

  it('clamps a nonsense quantity to 1 rather than billing a bulk order', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ id: 'cs_mp', url: 'https://checkout.stripe.test/mp' }), { status: 200 })));
    await makeProvider().createMarketplaceListingCheckoutSession({
      amountCents: 2500,
      currency: 'USD',
      productName: 'Onboarding board',
      quantity: 0,
      successUrl: 'https://app.example.com/ok',
      cancelUrl: 'https://app.example.com/no',
      metadata: {},
      idempotencyKey: 'mp-checkout:x',
    });
    const [, init] = vi.mocked(fetch).mock.calls[0]!;
    const body = new URLSearchParams(String(init?.body));
    expect(body.get('line_items[0][quantity]')).toBe('1');
    expect(body.get('metadata[quantity]')).toBe('1');
  });

  it('reads a paid listing as checkout.completed so the purchase registry settles it', async () => {
    const payload = JSON.stringify({
      type: 'checkout.session.completed',
      data: { object: {
        id: 'cs_mp',
        mode: 'payment',
        customer: 'cus_mp',
        metadata: {
          purchaseKind: 'marketplace_listing',
          tenantId: '7',
          buyerTenantId: '7',
          buyerRef: 'u-b',
          listingSlug: 'onboarding',
          quantity: '3',
        },
      } },
    });
    const event = await makeProvider().parseWebhook(payload, await sign(payload));
    expect(event).toMatchObject({
      type: 'checkout.completed',
      purchaseKind: 'marketplace_listing',
      tenantId: 7,
      checkoutSessionId: 'cs_mp',
      metadata: expect.objectContaining({ buyerRef: 'u-b', quantity: '3' }),
    });
  });
});

describe('Managed AgentHost checkout', () => {
  it('bills one monthly line at the requested host quantity and stamps purchaseKind on session and subscription metadata', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ id: 'cs_host', url: 'https://checkout.stripe.test/host', customer: null }), { status: 200 })));
    await makeProvider().createManagedAgentHostCheckoutSession({
      tenantId: 11, cartId: 'cart-host', billingEmail: 'ops@example.com', currency: 'USD', monthlyCents: 4900, quantity: 3,
      successUrl: 'https://builderforce.ai/pricing?managedHost=success', cancelUrl: 'https://builderforce.ai/pricing?managedHost=cancelled',
    });
    const [, init] = vi.mocked(fetch).mock.calls[0]!;
    const body = new URLSearchParams(String(init?.body));
    expect(body.get('mode')).toBe('subscription');
    expect(body.get('line_items[0][quantity]')).toBe('3');
    expect(body.get('line_items[0][price_data][unit_amount]')).toBe('4900');
    expect(body.get('line_items[0][price_data][recurring][interval]')).toBe('month');
    expect(body.get('line_items[1][quantity]')).toBeNull();
    expect(body.get('metadata[purchaseKind]')).toBe('managed_agent_host');
    expect(body.get('metadata[quantity]')).toBe('3');
    expect(body.get('subscription_data[metadata][purchaseKind]')).toBe('managed_agent_host');
    expect(body.get('subscription_data[metadata][quantity]')).toBe('3');
  });

  it('normalizes checkout completion as an add-on event, not a base-plan activation', async () => {
    const payload = JSON.stringify({ type: 'checkout.session.completed', data: { object: { mode: 'subscription', customer: 'cus_host', subscription: 'sub_host', customer_email: 'ops@example.com', metadata: { tenantId: '11', purchaseKind: 'managed_agent_host', cartId: 'cart-host', monthlyCents: '4900', quantity: '3' } } } });
    const event = await makeProvider().parseWebhook(payload, await sign(payload));
    expect(event).toMatchObject({ type: 'addon.activated', purchaseKind: 'managed_agent_host', tenantId: 11 });
    expect(event?.type).not.toBe('subscription.activated');
  });
});

describe('self-named purchases never activate the workspace plan', () => {
  const completed = (mode: string, metadata: Record<string, string>) => JSON.stringify({
    type: 'checkout.session.completed',
    data: { object: { id: 'cs_own', mode, customer: 'cus_own', subscription: mode === 'subscription' ? 'sub_own' : null, metadata } },
  });

  // Regression: a credit pack fell through to `subscription.activated` (default Pro),
  // and only a customer-id lookup that missed kept it from upgrading the workspace.
  it('reads a paid credit pack as its own checkout, carrying the signed metadata', async () => {
    const body = completed('payment', { purchaseKind: 'spawn_tokens', tenantId: '9', packId: 'spawn-10' });
    const event = await makeProvider().parseWebhook(body, await sign(body));
    expect(event).toMatchObject({
      type: 'checkout.completed', purchaseKind: 'spawn_tokens', tenantId: 9, checkoutSessionId: 'cs_own',
      metadata: { packId: 'spawn-10' },
    });
  });

  // A knowledge listing used to be its own `knowledge.purchased` event with its own
  // webhook branch; it is now one more kind the purchase registry settles.
  it('reads a knowledge listing sale as an ordinary self-named checkout', async () => {
    const body = completed('payment', { purchaseKind: 'knowledge_listing', tenantId: '42', buyerTenantId: '42', buyerUserId: 'u-b', listingId: 'l1' });
    const event = await makeProvider().parseWebhook(body, await sign(body));
    expect(event).toMatchObject({
      type: 'checkout.completed', purchaseKind: 'knowledge_listing', tenantId: 42,
      metadata: { buyerUserId: 'u-b', listingId: 'l1' },
    });
  });

  // A tenant invoice keeps its `invoice.paid` name (integration triggers subscribe
  // to it) but carries kind + metadata so the same registry settles it.
  it('reads a tenant invoice payment as invoice.paid for the SELLER, with its metadata', async () => {
    const body = completed('payment', { purchaseKind: 'tenant_invoice', invoiceRef: 'INV-1', invoiceTenantId: '7' });
    const event = await makeProvider().parseWebhook(body, await sign(body));
    expect(event).toMatchObject({
      type: 'invoice.paid', purchaseKind: 'tenant_invoice', tenantId: 7, checkoutSessionId: 'cs_own',
      metadata: { invoiceRef: 'INV-1' },
    });
  });

  it('reads a self-named subscription checkout as an add-on activation', async () => {
    const body = completed('subscription', { purchaseKind: 'spawn_plan', tenantId: '9' });
    const event = await makeProvider().parseWebhook(body, await sign(body));
    expect(event).toMatchObject({ type: 'addon.activated', purchaseKind: 'spawn_plan', tenantId: 9, externalSubscriptionId: 'sub_own' });
  });

  it.each([
    ['active', 'addon.activated'],
    ['past_due', 'addon.past_due'],
    ['canceled', 'addon.cancelled'],
  ])('maps a self-named subscription in %s to %s, not a plan event', async (status, expected) => {
    const body = JSON.stringify({
      type: 'customer.subscription.updated',
      data: { object: { id: 'sub_own', status, customer: 'cus_own', metadata: { purchaseKind: 'spawn_plan', tenantId: '9' } } },
    });
    const event = await makeProvider().parseWebhook(body, await sign(body));
    expect(event).toMatchObject({ type: expected, purchaseKind: 'spawn_plan', tenantId: 9 });
  });

  it('cancels a self-named subscription as an add-on when it is deleted', async () => {
    const body = JSON.stringify({
      type: 'customer.subscription.deleted',
      data: { object: { id: 'sub_own', customer: 'cus_own', metadata: { purchaseKind: 'spawn_plan', tenantId: '9' } } },
    });
    const event = await makeProvider().parseWebhook(body, await sign(body));
    expect(event).toMatchObject({ type: 'addon.cancelled', purchaseKind: 'spawn_plan', tenantId: 9 });
  });

  // Regression: after plan-price-migrate moved a Managed AgentHost item from $49 to $39, the next
  // subscription update carried the checkout's signed `monthlyCents: '4900'` and the recorder wrote
  // it back over the migrated amount. The amount must come from what the item bills now.
  it('regression: carries the billed item\'s unit amount, not the checkout\'s metadata amount', async () => {
    const body = JSON.stringify({
      type: 'customer.subscription.updated',
      data: { object: {
        id: 'sub_host', status: 'active', customer: 'cus_host',
        metadata: { purchaseKind: 'managed_agent_host', tenantId: '7', monthlyCents: '4900', quantity: '2' },
        items: { data: [{ id: 'si_host', price: { id: 'price_new', unit_amount: 3900, currency: 'usd', recurring: { interval: 'month' } } }] },
      } },
    });
    const event = await makeProvider().parseWebhook(body, await sign(body));
    expect(event).toMatchObject({ type: 'addon.activated', purchaseKind: 'managed_agent_host', tenantId: 7, monthlyCents: 3900 });
  });

  it('leaves the amount to the metadata when the payload carries no item', async () => {
    const body = JSON.stringify({
      type: 'customer.subscription.updated',
      data: { object: { id: 'sub_host', status: 'active', customer: 'cus_host', metadata: { purchaseKind: 'managed_agent_host', tenantId: '7', monthlyCents: '4900' } } },
    });
    const event = await makeProvider().parseWebhook(body, await sign(body));
    expect(event).not.toHaveProperty('monthlyCents');
  });
});

describe('createCardValidationSession — billing profile collection', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('requires a full billing address and creates a Customer for a Free tenant', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({
      id: 'cs_setup',
      url: 'https://checkout.stripe.test/setup',
      customer: null,
    }), { status: 200 })));

    await makeProvider().createCardValidationSession({
      tenantId: 7,
      billingEmail: 'billing@example.com',
      successUrl: 'https://builderforce.ai/pricing?card=validated',
      cancelUrl: 'https://builderforce.ai/pricing?card=cancelled',
    });

    const [, init] = vi.mocked(fetch).mock.calls[0]!;
    const params = new URLSearchParams(String(init?.body));
    expect(params.get('mode')).toBe('setup');
    expect(params.get('billing_address_collection')).toBe('required');
    expect(params.get('customer_creation')).toBe('always');
    expect(params.get('customer_email')).toBe('billing@example.com');
    expect(params.get('metadata[tenantId]')).toBe('7');
    expect(params.get('setup_intent_data[metadata][tenantId]')).toBe('7');
    expect(params.has('customer')).toBe(false);
  });

  it('updates the billing name/address on an existing Customer without sending customer_email', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({
      id: 'cs_setup',
      url: 'https://checkout.stripe.test/setup',
      customer: 'cus_existing',
    }), { status: 200 })));

    await makeProvider().createCardValidationSession({
      tenantId: 7,
      billingEmail: 'billing@example.com',
      externalCustomerId: 'cus_existing',
      successUrl: 'https://builderforce.ai/pricing?card=validated',
      cancelUrl: 'https://builderforce.ai/pricing?card=cancelled',
    });

    const [, init] = vi.mocked(fetch).mock.calls[0]!;
    const params = new URLSearchParams(String(init?.body));
    expect(params.get('customer')).toBe('cus_existing');
    expect(params.get('customer_update[address]')).toBe('auto');
    expect(params.get('customer_update[name]')).toBe('auto');
    expect(params.has('customer_email')).toBe(false);
    expect(params.has('customer_creation')).toBe(false);
  });
});

describe('verifyStripeSignature (via parseWebhook)', () => {
  it('accepts a correctly signed payload', async () => {
    const body = subscriptionUpdated('active');
    const event = await makeProvider().parseWebhook(body, await sign(body));
    expect(event?.type).toBe('subscription.renewed');
  });

  it('rejects a payload signed with the wrong secret', async () => {
    const body = subscriptionUpdated('active');
    const header = await sign(body, { secret: 'whsec_wrong' });
    await expect(makeProvider().parseWebhook(body, header)).rejects.toThrow(/signature/i);
  });

  it('rejects a tampered payload', async () => {
    const header = await sign(subscriptionUpdated('active'));
    await expect(makeProvider().parseWebhook(subscriptionUpdated('canceled'), header)).rejects.toThrow(/signature/i);
  });

  it('rejects a replayed payload outside the tolerance window', async () => {
    const body = subscriptionUpdated('active');
    // Correctly signed, but captured over an hour ago.
    const header = await sign(body, { ts: Math.floor(Date.now() / 1000) - 3600 });
    await expect(makeProvider().parseWebhook(body, header)).rejects.toThrow(/signature/i);
  });

  it('accepts when any v1 signature matches, as during secret rotation', async () => {
    const body = subscriptionUpdated('active');
    const header = await sign(body, { extraV1: 'deadbeef' });
    const event = await makeProvider().parseWebhook(body, header);
    expect(event?.type).toBe('subscription.renewed');
  });

  it('rejects a header with no signature', async () => {
    const body = subscriptionUpdated('active');
    await expect(makeProvider().parseWebhook(body, 't=123')).rejects.toThrow(/signature/i);
  });
});

describe('customer.subscription.updated status mapping', () => {
  it.each([
    ['active', 'subscription.renewed'],
    ['trialing', 'subscription.renewed'],
    ['past_due', 'subscription.past_due'],
    ['unpaid', 'subscription.past_due'],
    ['canceled', 'subscription.cancelled'],
  ])('maps %s to %s', async (status, expected) => {
    const body = subscriptionUpdated(status);
    const event = await makeProvider().parseWebhook(body, await sign(body));
    expect(event?.type).toBe(expected);
  });

  // Regression: these once fell through to `subscription.renewed`, which activates a
  // paid plan — so an unpaid or cancelled customer would have kept Pro for free.
  it.each(['incomplete', 'incomplete_expired', 'paused'])(
    'ignores %s rather than treating it as a renewal',
    async (status) => {
      const body = subscriptionUpdated(status);
      expect(await makeProvider().parseWebhook(body, await sign(body))).toBeNull();
    },
  );

  it('never reports a renewal for a cancelled subscription', async () => {
    const body = subscriptionUpdated('canceled');
    const event = await makeProvider().parseWebhook(body, await sign(body));
    expect(event?.type).not.toBe('subscription.renewed');
  });
});

describe('checkout.session.completed', () => {
  const session = JSON.stringify({
    type: 'checkout.session.completed',
    data: {
      object: {
        id: 'cs_123',
        mode: 'subscription',
        customer: 'cus_123',
        subscription: 'sub_123',
        customer_email: 'billing@example.com',
        metadata: { tenantId: '7', billingCycle: 'yearly', targetPlan: 'teams', seats: '5', discountRedemptionId: 'redemption-1', salesReferralId: 'referral-1' },
      },
    },
  });

  it('reads card details off the subscription, which the session payload lacks', async () => {
    stubCardFetch({ default_payment_method: { card: { brand: 'visa', last4: '4242' } } });
    const event = await makeProvider().parseWebhook(session, await sign(session));

    expect(event?.paymentBrand).toBe('visa');
    expect(event?.paymentLast4).toBe('4242');
    expect(fetch).toHaveBeenCalledWith(
      expect.stringContaining('/v1/subscriptions/sub_123'),
      expect.anything(),
    );
  });

  it('falls back to the latest invoice payment method', async () => {
    stubCardFetch({
      default_payment_method: null,
      latest_invoice: { payment_intent: { payment_method: { card: { brand: 'amex', last4: '0005' } } } },
    });
    const event = await makeProvider().parseWebhook(session, await sign(session));
    expect(event?.paymentBrand).toBe('amex');
    expect(event?.paymentLast4).toBe('0005');
  });

  it('still activates when the card lookup fails', async () => {
    stubCardFetch({}, false);
    const event = await makeProvider().parseWebhook(session, await sign(session));

    expect(event?.type).toBe('subscription.activated');
    expect(event?.seats).toBe(5);
    // Omitted rather than blank, so the tenant's existing card is left untouched.
    expect(event?.paymentBrand).toBeUndefined();
  });

  it('carries plan, cycle, seats and email through to activation', async () => {
    stubCardFetch({ default_payment_method: { card: { brand: 'visa', last4: '4242' } } });
    const event = await makeProvider().parseWebhook(session, await sign(session));

    expect(event).toMatchObject({
      type: 'subscription.activated',
      tenantId: 7,
      externalCustomerId: 'cus_123',
      externalSubscriptionId: 'sub_123',
      billingCycle: 'yearly',
      targetPlan: 'teams',
      seats: 5,
      billingEmail: 'billing@example.com',
      discountRedemptionId: 'redemption-1',
      salesReferralId: 'referral-1',
    });
  });

  it('maps a first-time Free account setup back to signed tenant metadata', async () => {
    const setup = JSON.stringify({
      type: 'checkout.session.completed',
      data: {
        object: {
          id: 'cs_setup',
          mode: 'setup',
          customer: 'cus_new',
          setup_intent: 'seti_123',
          customer_details: { email: 'free@example.com' },
          metadata: { tenantId: '19', purpose: 'card_validation' },
        },
      },
    });
    stubCardFetch({ payment_method: { id: 'pm_new', card: { brand: 'visa', last4: '4242' } } });

    const event = await makeProvider().parseWebhook(setup, await sign(setup));

    expect(event).toMatchObject({
      type: 'card.validated',
      tenantId: 19,
      externalCustomerId: 'cus_new',
      billingEmail: 'free@example.com',
      paymentMethodId: 'pm_new',
    });
  });
});

/**
 * Card removal. We store only brand + last4 of a validated card, never the
 * payment-method id, so revoking means "detach whatever this CUSTOMER has" —
 * list, then detach each. The states that matter are the ones where a naive
 * implementation would throw at the user instead of completing their request.
 */
describe('detachCards', () => {
  afterEach(() => vi.unstubAllGlobals());

  /** Stub fetch with an ordered script of [status, body] responses. */
  function stubSequence(steps: Array<[number, unknown]>): { calls: Array<{ url: string; method?: string }> } {
    const calls: Array<{ url: string; method?: string }> = [];
    let i = 0;
    vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
      calls.push({ url, method: init?.method });
      const [status, body] = steps[Math.min(i++, steps.length - 1)]!;
      return new Response(JSON.stringify(body), { status });
    }));
    return { calls };
  }

  it('detaches every card the customer has and reports the count', async () => {
    const { calls } = stubSequence([
      [200, { data: [{ id: 'pm_1' }, { id: 'pm_2' }] }],
      [200, {}],
      [200, {}],
    ]);

    await expect(makeProvider().detachCards({ externalCustomerId: 'cus_123' })).resolves.toBe(2);
    expect(calls[0]!.url).toContain('/v1/payment_methods?customer=cus_123');
    expect(calls[1]).toMatchObject({ url: expect.stringContaining('/pm_1/detach'), method: 'POST' });
    expect(calls[2]).toMatchObject({ url: expect.stringContaining('/pm_2/detach'), method: 'POST' });
  });

  it('is a no-op for a customer with nothing stored', async () => {
    stubSequence([[200, { data: [] }]]);
    await expect(makeProvider().detachCards({ externalCustomerId: 'cus_empty' })).resolves.toBe(0);
  });

  it('treats an unknown customer as already-clean rather than an error', async () => {
    // The caller's goal is "the processor no longer holds their card". A 404
    // customer already satisfies that, so failing here would block a removal
    // that has nothing left to do.
    stubSequence([[404, { error: { message: 'No such customer' } }]]);
    await expect(makeProvider().detachCards({ externalCustomerId: 'cus_gone' })).resolves.toBe(0);
  });

  it('tolerates an already-detached card (Stripe 400s on a re-detach)', async () => {
    stubSequence([
      [200, { data: [{ id: 'pm_1' }] }],
      [400, { error: { message: 'already detached' } }],
    ]);
    // Desired end state reached, so no throw — but it wasn't detached by US.
    await expect(makeProvider().detachCards({ externalCustomerId: 'cus_123' })).resolves.toBe(0);
  });

  it('skips the network entirely when there is no customer id', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    await expect(makeProvider().detachCards({ externalCustomerId: '' })).resolves.toBe(0);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('detaches ONLY the named card when the payment-method id is known', async () => {
    // The post-0346 path. Detaching by id is what makes a REPLACE safe (revoke the
    // displaced card, not the one just validated) and what a multi-card tenant needs.
    const { calls } = stubSequence([[200, {}]]);

    await expect(makeProvider().detachCards({ paymentMethodId: 'pm_old', externalCustomerId: 'cus_123' }))
      .resolves.toBe(1);

    // One call, straight to the detach — the customer sweep must not run.
    expect(calls).toHaveLength(1);
    expect(calls[0]).toMatchObject({ url: expect.stringContaining('/pm_old/detach'), method: 'POST' });
    expect(calls[0]!.url).not.toContain('payment_methods?customer');
  });

  it('treats a card the processor no longer knows as already removed', async () => {
    stubSequence([[404, { error: { message: 'No such PaymentMethod' } }]]);
    await expect(makeProvider().detachCards({ paymentMethodId: 'pm_gone' })).resolves.toBe(0);
  });

  it('surfaces a real provider failure instead of silently reporting success', async () => {
    stubSequence([[500, { error: { message: 'Stripe is down' } }]]);
    await expect(makeProvider().detachCards({ externalCustomerId: 'cus_123' })).rejects.toThrow(/Stripe is down/);
  });
});

describe('purchase.reversed mapping (refunds and disputes)', () => {
  const VOICE_META = { purchaseKind: 'marketplace_voice', cloneId: '7', buyerTenantId: '9', buyerUserId: 'u1' };
  const intentFetch = (meta: Record<string, string> | null, status = 200) =>
    vi.stubGlobal('fetch', vi.fn(async () => (meta === null && status === 200
      ? new Response('{}', { status: 404 })
      : new Response(JSON.stringify({ metadata: meta }), { status }))));
  const event = (type: string, object: Record<string, unknown>) => JSON.stringify({ type, data: { object } });
  const parse = async (body: string) => makeProvider().parseWebhook(body, await sign(body));

  it('maps a FULL refund to purchase.reversed with the signed metadata', async () => {
    intentFetch(VOICE_META);
    const e = await parse(event('charge.refunded', { refunded: true, payment_intent: 'pi_1', customer: 'cus_1' }));
    expect(e).toMatchObject({ type: 'purchase.reversed', purchaseKind: 'marketplace_voice', tenantId: 9, metadata: { cloneId: '7' } });
  });

  const refundList = (...refunds: Array<[string, number, string?]>) =>
    ({ data: refunds.map(([id, amount, status = 'succeeded']) => ({ id, amount, status })), has_more: false });

  it('maps a PARTIAL refund with its distinct refund objects, and ignores a charge with nothing refunded', async () => {
    intentFetch(VOICE_META);
    expect(await parse(event('charge.refunded', {
      refunded: false, amount: 1000, amount_refunded: 300, payment_intent: 'pi_1', refunds: refundList(['re_a', 200], ['re_b', 100], ['re_x', 50, 'failed']),
    }))).toMatchObject({
      type: 'purchase.reversed', purchaseKind: 'marketplace_voice',
      refundProgress: { chargeCents: 1000, full: false, refunds: [{ id: 're_a', cents: 200 }, { id: 're_b', cents: 100 }] },
    });
    expect(await parse(event('charge.refunded', { refunded: false, payment_intent: 'pi_1' }))).toBeNull();
    // A partial refund with no refund to key on (no list, no charge id) reverses nothing.
    expect(await parse(event('charge.refunded', { refunded: false, amount: 1000, amount_refunded: 300, payment_intent: 'pi_1' }))).toBeNull();
    const full = await parse(event('charge.refunded', { refunded: true, amount: 1000, amount_refunded: 1000, payment_intent: 'pi_1', refunds: refundList(['re_a', 1000]) }));
    expect(full?.refundProgress).toEqual({ chargeCents: 1000, full: true, refunds: [{ id: 're_a', cents: 1000 }] });
    const bare = await parse(event('charge.refunded', { refunded: true, payment_intent: 'pi_1' }));
    expect(bare).toMatchObject({ type: 'purchase.reversed' });
    expect(bare?.refundProgress).toBeUndefined();
  });

  it('fetches every page of the refund list when the payload list is absent or truncated', async () => {
    const urls: string[] = [];
    vi.stubGlobal('fetch', vi.fn(async (url: string) => {
      urls.push(url);
      if (url.includes('/payment_intents/')) return new Response(JSON.stringify({ metadata: VOICE_META }), { status: 200 });
      if (!url.includes('starting_after')) return new Response(JSON.stringify({ data: [{ id: 're_a', amount: 200, status: 'succeeded' }], has_more: true }), { status: 200 });
      return new Response(JSON.stringify({ data: [{ id: 're_b', amount: 300, status: 'pending' }], has_more: false }), { status: 200 });
    }));
    const e = await parse(event('charge.refunded', {
      id: 'ch_1', refunded: false, amount: 1000, amount_refunded: 500, payment_intent: 'pi_1', refunds: { data: [{ id: 're_a', amount: 200 }], has_more: true },
    }));
    expect(e?.refundProgress).toEqual({ chargeCents: 1000, full: false, refunds: [{ id: 're_a', cents: 200 }, { id: 're_b', cents: 300 }] });
    expect(urls.filter((url) => url.includes('/v1/refunds?charge=ch_1'))).toHaveLength(2);
    expect(urls.some((url) => url.includes('starting_after=re_a'))).toBe(true);
  });

  it('hands a FULLY refunded plan invoice on as plan_invoice; a partial one reverses nothing', async () => {
    intentFetch({});
    expect(await parse(event('charge.refunded', { refunded: true, invoice: 'in_1', customer: 'cus_1', payment_intent: 'pi_9' })))
      .toMatchObject({ type: 'purchase.reversed', purchaseKind: 'plan_invoice', metadata: { invoiceId: 'in_1', customerId: 'cus_1' } });
    expect(await parse(event('charge.refunded', { refunded: false, amount: 1000, amount_refunded: 10, invoice: 'in_1', customer: 'cus_1', payment_intent: 'pi_9' })))
      .toBeNull();
  });

  it('does NOT reverse on charge.dispute.created or funds_withdrawn (only a lost close does)', async () => {
    intentFetch(VOICE_META);
    expect(await parse(event('charge.dispute.created', { payment_intent: 'pi_1' }))).toBeNull();
    expect(await parse(event('charge.dispute.funds_withdrawn', { payment_intent: 'pi_1' }))).toBeNull();
  });

  it('a dispute closed as WON maps to null; closed as LOST maps to purchase.reversed', async () => {
    intentFetch(VOICE_META);
    expect(await parse(event('charge.dispute.closed', { status: 'won', payment_intent: 'pi_1' }))).toBeNull();
    const lost = await parse(event('charge.dispute.closed', { status: 'lost', payment_intent: 'pi_1' }));
    expect(lost).toMatchObject({ type: 'purchase.reversed', purchaseKind: 'marketplace_voice' });
  });

  it("carries a non-voice purchase's own kind, and ignores a charge that is not ours", async () => {
    intentFetch({ purchaseKind: 'knowledge_listing', buyerTenantId: '4', tenantId: '4' });
    expect(await parse(event('charge.refunded', { refunded: true, payment_intent: 'pi_2' })))
      .toMatchObject({ type: 'purchase.reversed', purchaseKind: 'knowledge_listing', tenantId: 4 });
    intentFetch({});
    expect(await parse(event('charge.refunded', { refunded: true, payment_intent: 'pi_3' }))).toBeNull();
    intentFetch(null); // 404: not an intent of ours
    expect(await parse(event('charge.refunded', { refunded: true, payment_intent: 'pi_4' }))).toBeNull();
  });

  it('a failing payment-intent lookup throws WebhookUpstreamError (never a signature error)', async () => {
    intentFetch({}, 500);
    await expect(parse(event('charge.refunded', { refunded: true, payment_intent: 'pi_5' }))).rejects.toBeInstanceOf(WebhookUpstreamError);
    vi.stubGlobal('fetch', vi.fn(async () => { throw new TypeError('network down'); }));
    await expect(parse(event('charge.refunded', { refunded: true, payment_intent: 'pi_6' }))).rejects.toBeInstanceOf(WebhookUpstreamError);
  });
});

describe('invoice.paid -> subscription.invoice_paid (the monthly credit grant trigger)', () => {
  const START = 1_796_515_200; // 2026-12-06T00:00:00Z
  const END = 1_799_193_600; // 2027-01-06T00:00:00Z
  const invoice = (patch: Record<string, unknown> = {}) => JSON.stringify({
    type: 'invoice.paid',
    data: {
      object: {
        id: 'in_1', customer: 'cus_1', subscription: 'sub_1', billing_reason: 'subscription_cycle',
        subscription_details: { metadata: {} },
        lines: { data: [{ quantity: 3, period: { start: START, end: END }, metadata: {} }] },
        ...patch,
      },
    },
  });
  const parse = async (body: string) => makeProvider().parseWebhook(body, await sign(body));

  it('maps a plan subscription invoice to the period, seats and invoice id', async () => {
    expect(await parse(invoice())).toMatchObject({
      type: 'subscription.invoice_paid', externalCustomerId: 'cus_1', externalSubscriptionId: 'sub_1',
      seats: 3, invoiceId: 'in_1', periodStart: new Date(START * 1000).toISOString(), periodEnd: new Date(END * 1000).toISOString(),
    });
  });

  it('counts a missing line quantity as one seat', async () => {
    const body = invoice({ lines: { data: [{ period: { start: START, end: END } }] } });
    expect(await parse(body)).toMatchObject({ seats: 1 });
  });

  it('ignores invoices that are not a plan subscription period', async () => {
    expect(await parse(invoice({ subscription: null }))).toBeNull();
    expect(await parse(invoice({ billing_reason: 'manual' }))).toBeNull();
    expect(await parse(invoice({ lines: { data: [] } }))).toBeNull();
  });

  it('never maps a self-named flow subscription (Spawn, extension plan, phone) to a plan grant', async () => {
    expect(await parse(invoice({ subscription_details: { metadata: { purchaseKind: 'spawn_plan' } } }))).toBeNull();
    const lineKind = invoice({ lines: { data: [{ quantity: 1, period: { start: START, end: END }, metadata: { purchaseKind: 'extension_plan' } }] } });
    expect(await parse(lineKind)).toBeNull();
  });
});
