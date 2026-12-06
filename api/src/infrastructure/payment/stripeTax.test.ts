import { afterEach, describe, expect, it, vi } from 'vitest';
import { calculateTax, recordTaxTransaction, stripeTaxEnabled } from './stripeTax';

afterEach(() => vi.unstubAllGlobals());

function stubStripe(status: number, body: unknown) {
  const fetchMock = vi.fn(async () => new Response(JSON.stringify(body), { status }));
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

describe('stripeTaxEnabled', () => {
  it('is on only for true / 1 / on', () => {
    expect(stripeTaxEnabled({ STRIPE_TAX_ENABLED: 'true' })).toBe(true);
    expect(stripeTaxEnabled({ STRIPE_TAX_ENABLED: ' ON ' })).toBe(true);
    expect(stripeTaxEnabled({ STRIPE_TAX_ENABLED: '1' })).toBe(true);
    expect(stripeTaxEnabled({ STRIPE_TAX_ENABLED: 'false' })).toBe(false);
    expect(stripeTaxEnabled({})).toBe(false);
  });
});

describe('calculateTax', () => {
  it('posts the customer and an exclusive line, keyed, and returns the total to charge', async () => {
    const fetchMock = stubStripe(200, { id: 'taxcalc_1', amount_total: 2170, tax_amount_exclusive: 170 });
    const calc = await calculateTax('sk', { customerId: 'cus_1', amountCents: 2000, currency: 'USD', reference: 'r1', idempotencyKey: 'k1' });
    expect(calc).toEqual({ calculationId: 'taxcalc_1', amountTotalCents: 2170, taxCents: 170 });
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit & { headers: Record<string, string> }];
    expect(url).toBe('https://api.stripe.com/v1/tax/calculations');
    expect(init.headers['Idempotency-Key']).toBe('k1');
    const body = new URLSearchParams(String(init.body));
    expect(body.get('customer')).toBe('cus_1');
    expect(body.get('currency')).toBe('usd');
    expect(body.get('line_items[0][amount]')).toBe('2000');
    expect(body.get('line_items[0][tax_behavior]')).toBe('exclusive');
  });

  it('throws Stripe\'s message when the calculation is refused', async () => {
    stubStripe(400, { error: { message: 'customer location invalid' } });
    await expect(calculateTax('sk', { customerId: 'c', amountCents: 1, currency: 'usd', reference: 'r', idempotencyKey: 'k' }))
      .rejects.toThrow('Stripe tax calculation failed: customer location invalid');
  });
});

describe('recordTaxTransaction', () => {
  it('commits the calculation, keyed', async () => {
    const fetchMock = stubStripe(200, { id: 'tax_txn_1' });
    await recordTaxTransaction('sk', { calculationId: 'taxcalc_1', reference: 'ref', idempotencyKey: 'k2' });
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit & { headers: Record<string, string> }];
    expect(url).toBe('https://api.stripe.com/v1/tax/transactions/create_from_calculation');
    expect(init.headers['Idempotency-Key']).toBe('k2');
    expect(new URLSearchParams(String(init.body)).get('calculation')).toBe('taxcalc_1');
  });
});
