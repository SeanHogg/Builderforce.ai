import { afterEach, describe, expect, it, vi } from 'vitest';
import { checkoutSessionParams, type HostedCheckoutDescriptor } from './stripeCheckoutSession';
import { StripeProvider } from './StripeProvider';

const base: HostedCheckoutDescriptor = {
  mode: 'payment',
  lineItems: [{ quantity: 1, unitAmountCents: 1000, currency: 'usd', name: 'Pack' }],
  successUrl: 'https://x/s',
  cancelUrl: 'https://x/c',
  customerEmail: 'a@b.co',
  metadata: { purchaseKind: 'credit_pack' },
};

afterEach(() => vi.unstubAllGlobals());

describe('checkoutSessionParams tax', () => {
  it('flag on, no customer: automatic tax and required billing address', () => {
    const p = checkoutSessionParams({ ...base, automaticTax: true });
    expect(p.get('automatic_tax[enabled]')).toBe('true');
    expect(p.get('billing_address_collection')).toBe('required');
    expect(p.has('customer_update[address]')).toBe(false);
  });

  it('flag on, customer attached: customer address is updated from the page', () => {
    const p = checkoutSessionParams({ ...base, customerEmail: null, extraParams: { customer: 'cus_1' }, automaticTax: true });
    expect(p.get('automatic_tax[enabled]')).toBe('true');
    expect(p.get('customer_update[address]')).toBe('auto');
    expect(p.has('billing_address_collection')).toBe(false);
  });

  it('flag off: params are unchanged', () => {
    const off = checkoutSessionParams(base).toString();
    expect(off).not.toContain('automatic_tax');
    expect(off).not.toContain('billing_address_collection');
    expect(checkoutSessionParams({ ...base, automaticTax: false }).toString()).toBe(off);
  });
});

describe('retrieveCheckoutSession', () => {
  it('regression: a taxed pack settles on the subtotal — tax is excluded from the amount credited/compared', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({
      id: 'cs_1', payment_status: 'paid', amount_total: 1085, total_details: { amount_tax: 85 }, currency: 'usd', metadata: {},
    }), { status: 200 })));
    const provider = new StripeProvider({
      secretKey: 'sk', webhookSecret: 'wh', priceProMonthly: '', priceProYearly: '', priceTeamsMonthly: '', priceTeamsYearly: '',
    });
    expect((await provider.retrieveCheckoutSession('cs_1'))?.amountTotalCents).toBe(1000);
  });
});
