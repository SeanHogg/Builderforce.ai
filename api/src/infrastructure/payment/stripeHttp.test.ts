import { afterEach, describe, expect, it, vi } from 'vitest';
import { derivedIdempotencyKey, stripePost, stripeRequest } from './stripeHttp';
import { StripeProvider } from './StripeProvider';
import { stripePurchaseReversal } from './stripePurchaseReversal';
import { getPayoutProvider } from '../../application/payouts/payoutProviders';

const SK = 'sk_test_key';

function makeProvider(): StripeProvider {
  return new StripeProvider({
    secretKey: SK, webhookSecret: 'whsec_x',
    priceProMonthly: 'price_a', priceProYearly: 'price_b', priceTeamsMonthly: 'price_c', priceTeamsYearly: 'price_d',
  });
}

const ok = (body: unknown = {}, status = 200) => new Response(JSON.stringify(body), { status });
const stubFetch = (impl: (url: string, init?: RequestInit) => Response | Promise<Response>) => {
  const fn = vi.fn(async (url: string, init?: RequestInit) => impl(String(url), init));
  vi.stubGlobal('fetch', fn);
  return fn;
};
const headersOf = (fn: ReturnType<typeof vi.fn>, call = 0) => (fn.mock.calls[call]![1] as RequestInit).headers as Record<string, string>;
const initOf = (fn: ReturnType<typeof vi.fn>, call = 0) => fn.mock.calls[call]![1] as RequestInit;

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('stripeRequest / stripePost', () => {
  it('sends Bearer auth, form encoding and the idempotency key on a POST', async () => {
    const fn = stubFetch(() => ok({ id: 'x' }));
    await stripePost(SK, 'https://api.stripe.com/v1/things', new URLSearchParams({ a: '1' }), 'Thing error', 'key-1');
    expect(fn.mock.calls[0]![0]).toBe('https://api.stripe.com/v1/things');
    expect(initOf(fn).method).toBe('POST');
    expect(initOf(fn).body).toBe('a=1');
    expect(headersOf(fn)).toEqual({
      Authorization: `Bearer ${SK}`,
      'Content-Type': 'application/x-www-form-urlencoded',
      'Idempotency-Key': 'key-1',
    });
  });

  it('GET carries no body, no content type and never an idempotency key', async () => {
    const fn = stubFetch(() => ok());
    await stripeRequest(SK, 'https://api.stripe.com/v1/things/1', { idempotencyKey: 'ignored' });
    expect(initOf(fn).method).toBe('GET');
    expect(initOf(fn).body).toBeUndefined();
    expect(headersOf(fn)).toEqual({ Authorization: `Bearer ${SK}` });
  });

  it('DELETE is supported', async () => {
    const fn = stubFetch(() => ok());
    await stripeRequest(SK, 'https://api.stripe.com/v1/things/1', { method: 'DELETE' });
    expect(initOf(fn).method).toBe('DELETE');
  });

  it('throws "<failure>: <stripe message>" on a non-ok POST', async () => {
    stubFetch(() => ok({ error: { message: 'Card declined' } }, 402));
    await expect(stripePost(SK, 'https://api.stripe.com/v1/x', new URLSearchParams(), 'Stripe x error'))
      .rejects.toThrow('Stripe x error: Card declined');
  });
});

describe('derivedIdempotencyKey', () => {
  it('is stable for the same scope + material and differs when either changes', async () => {
    const a = await derivedIdempotencyKey('s', 'm');
    expect(await derivedIdempotencyKey('s', 'm')).toBe(a);
    expect(await derivedIdempotencyKey('s', 'm2')).not.toBe(a);
    expect(await derivedIdempotencyKey('s2', 'm')).not.toBe(a);
  });

  it('hourly keys hold within an hour and roll over after it', async () => {
    const t = Date.UTC(2026, 0, 1, 10, 0, 0);
    const a = await derivedIdempotencyKey('s', 'm', { hourly: true, now: t });
    expect(await derivedIdempotencyKey('s', 'm', { hourly: true, now: t + 59 * 60_000 })).toBe(a);
    expect(await derivedIdempotencyKey('s', 'm', { hourly: true, now: t + 61 * 60_000 })).not.toBe(a);
  });
});

describe('regression: card-validation checkout carries an Idempotency-Key', () => {
  const opts = { tenantId: 7, billingEmail: 'b@example.com', successUrl: 'https://x/ok', cancelUrl: 'https://x/no' };

  it('sends one, via the shared helper (POST, Bearer, form body)', async () => {
    const fn = stubFetch(() => ok({ id: 'cs_1', url: 'https://c/1', customer: null }));
    await makeProvider().createCardValidationSession(opts);
    expect(fn.mock.calls[0]![0]).toBe('https://api.stripe.com/v1/checkout/sessions');
    expect(initOf(fn).method).toBe('POST');
    expect(headersOf(fn).Authorization).toBe(`Bearer ${SK}`);
    expect(headersOf(fn)['Idempotency-Key']).toMatch(/^builderforce-card-validation-7-[0-9a-f]{32}$/);
  });

  it('a retry with the same business id sends the SAME key; another tenant sends another', async () => {
    const fn = stubFetch(() => ok({ id: 'cs_1', url: 'https://c/1', customer: null }));
    await makeProvider().createCardValidationSession(opts);
    await makeProvider().createCardValidationSession(opts);
    await makeProvider().createCardValidationSession({ ...opts, tenantId: 8 });
    expect(headersOf(fn, 1)['Idempotency-Key']).toBe(headersOf(fn, 0)['Idempotency-Key']);
    expect(headersOf(fn, 2)['Idempotency-Key']).not.toBe(headersOf(fn, 0)['Idempotency-Key']);
  });

  it('keeps the error text callers saw before', async () => {
    stubFetch(() => ok({ error: { message: 'boom' } }, 500));
    await expect(makeProvider().createCardValidationSession(opts)).rejects.toThrow('Stripe card-validation error: boom');
  });
});

describe('regression: every migrated Stripe call goes through the shared helper', () => {
  it('plan checkout with no business id still sends a derived key', async () => {
    const fn = stubFetch(() => ok({ id: 'cs', url: 'u', customer: null }));
    await makeProvider().createBusinessPhoneCheckoutSession({
      tenantId: 7, cartId: 'cart-7', billingEmail: 'b@example.com', currency: 'USD', activationCents: 100, monthlyCents: 50,
      successUrl: 'https://x/ok', cancelUrl: 'https://x/no',
    });
    expect(headersOf(fn)['Idempotency-Key']).toMatch(/^builderforce-checkout-/);
  });

  it('a checkout that supplies its own business id keeps it verbatim', async () => {
    const fn = stubFetch(() => ok({ id: 'cs', url: 'u' }));
    await makeProvider().createOneTimeCheckoutSession({
      amountCents: 100, currency: 'USD', productName: 'p', successUrl: 'https://x/ok', cancelUrl: 'https://x/no',
      metadata: {}, idempotencyKey: 'mp-checkout:li_1',
    });
    expect(headersOf(fn)['Idempotency-Key']).toBe('mp-checkout:li_1');
  });

  it('connect account create + link are keyed; status read is a bare GET', async () => {
    const fn = stubFetch((url) => ok(url.includes('/account_links') ? { url: 'https://l' } : { id: 'acct_1' }));
    const p = makeProvider();
    await p.createConnectedAccount({ email: 'e@x.com', country: 'us', metadata: { tenantId: '7' } });
    await p.createConnectedAccount({ email: 'e@x.com', country: 'us', metadata: { tenantId: '7' } });
    await p.createConnectedAccountLink({ accountId: 'acct_1', returnUrl: 'https://r', refreshUrl: 'https://f' });
    expect(fn.mock.calls[0]![0]).toBe('https://api.stripe.com/v1/accounts');
    expect(headersOf(fn, 0)['Idempotency-Key']).toMatch(/^builderforce-connect-account-/);
    expect(headersOf(fn, 1)['Idempotency-Key']).toBe(headersOf(fn, 0)['Idempotency-Key']);
    expect(fn.mock.calls[2]![0]).toBe('https://api.stripe.com/v1/account_links');
    expect(headersOf(fn, 2)['Idempotency-Key']).toMatch(/^builderforce-account-link-acct_1-/);

    fn.mockClear();
    fn.mockImplementation(async () => ok({ id: 'acct_1' }));
    await p.connectedAccountStatus('acct_1');
    expect(fn.mock.calls[0]![0]).toBe('https://api.stripe.com/v1/accounts/acct_1');
    expect(initOf(fn).method).toBe('GET');
    expect(headersOf(fn)).toEqual({ Authorization: `Bearer ${SK}` });
  });

  it('retrieveCheckoutSession is a GET through the helper', async () => {
    const fn = stubFetch(() => ok({ id: 'cs_1' }));
    await makeProvider().retrieveCheckoutSession('cs_1');
    expect(fn.mock.calls[0]![0]).toBe('https://api.stripe.com/v1/checkout/sessions/cs_1');
    expect(initOf(fn).method).toBe('GET');
    expect(headersOf(fn)).toEqual({ Authorization: `Bearer ${SK}` });
  });

  it('addInvoiceItem keeps its caller-supplied key', async () => {
    const fn = stubFetch(() => ok({ id: 'ii_1' }));
    await makeProvider().addInvoiceItem({
      externalCustomerId: 'cus_1', amountCents: 500, currency: 'USD', description: 'd', metadata: { a: 'b' }, idempotencyKey: 'sweep-1',
    } as never);
    expect(fn.mock.calls[0]![0]).toBe('https://api.stripe.com/v1/invoiceitems');
    expect(headersOf(fn)['Idempotency-Key']).toBe('sweep-1');
    expect(headersOf(fn)['Content-Type']).toBe('application/x-www-form-urlencoded');
  });

  it('detach by id is a keyed POST with no body; list is a bare GET; cancel is a DELETE without a key', async () => {
    const fn = stubFetch(() => ok({ data: [] }));
    const p = makeProvider();
    await p.detachCards({ paymentMethodId: 'pm_1' });
    expect(initOf(fn).method).toBe('POST');
    expect(initOf(fn).body).toBeUndefined();
    expect(headersOf(fn)['Idempotency-Key']).toBe('builderforce-detach-pm_1');

    fn.mockClear();
    await p.detachCards({ externalCustomerId: 'cus_1' });
    expect(fn.mock.calls[0]![0]).toBe('https://api.stripe.com/v1/payment_methods?customer=cus_1&type=card&limit=100');
    expect(initOf(fn).method).toBe('GET');

    fn.mockClear();
    await p.cancelSubscription('sub_1');
    expect(fn.mock.calls[0]![0]).toBe('https://api.stripe.com/v1/subscriptions/sub_1');
    expect(initOf(fn).method).toBe('DELETE');
    expect(headersOf(fn)).toEqual({ Authorization: `Bearer ${SK}` });
  });

  it('the discount coupon keeps its deterministic key', async () => {
    const fn = stubFetch((url) => ok(url.endsWith('/coupons') ? { id: 'c' } : { id: 'cs', url: 'u', customer: null }));
    await makeProvider().createCheckoutSession({
      tenantId: 7, targetPlan: 'pro' as never, billingCycle: 'yearly' as never, billingEmail: 'b@example.com',
      successUrl: 'https://x/ok', cancelUrl: 'https://x/no',
      discount: { id: '11111111-2222-3333-4444-555555555555', code: 'A', percentOff: 50, durationYears: 1, redemptionId: 'r' },
    });
    expect(headersOf(fn, 0)['Idempotency-Key']).toBe('builderforce-discount-bf_11111111222233334444555555555555_50_12');
  });

  it('the purchase-reversal intent lookup is a GET through the helper', async () => {
    const fn = stubFetch(() => ok({ metadata: { purchaseKind: 'k' } }));
    await stripePurchaseReversal({ type: 'charge.refunded', data: { object: { refunded: true, payment_intent: 'pi_1' } } }, SK);
    expect(fn.mock.calls[0]![0]).toBe('https://api.stripe.com/v1/payment_intents/pi_1');
    expect(headersOf(fn)).toEqual({ Authorization: `Bearer ${SK}` });
  });

  it('the transfer payout is a keyed POST by the platform key, keyed by our reference', async () => {
    const fn = stubFetch(() => ok({ id: 'tr_1' }));
    const result = await getPayoutProvider('stripe')!.sendPayout(
      { externalAccountId: 'acct_9', fields: { platformSecretKey: 'sk_platform' } } as never,
      { amountCents: 1200, currency: 'USD', memo: 'm', reference: 'payout-ref-1' } as never,
    );
    expect(result).toMatchObject({ ok: true, externalRef: 'tr_1' });
    expect(fn.mock.calls[0]![0]).toBe('https://api.stripe.com/v1/transfers');
    expect(initOf(fn).method).toBe('POST');
    expect(headersOf(fn)).toEqual({
      Authorization: 'Bearer sk_platform',
      'Content-Type': 'application/x-www-form-urlencoded',
      'Idempotency-Key': 'payout-ref-1',
    });
    expect(new URLSearchParams(String(initOf(fn).body)).get('destination')).toBe('acct_9');
  });

  it('a failing card lookup does not fail the webhook (the catch reports and returns undefined)', async () => {
    // fetchCard is reached through parseWebhook; a network throw must still resolve to undefined.
    vi.stubGlobal('fetch', vi.fn(async () => { throw new TypeError('network down'); }));
    const card = await (makeProvider() as unknown as { fetchCard(u: string): Promise<unknown> }).fetchCard('https://api.stripe.com/v1/subscriptions/sub_1');
    expect(card).toBeUndefined();
  });
});
