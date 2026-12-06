import { describe, expect, it } from 'vitest';
import { AI_CREDITS_KIND, CREDIT_PACKS, creditPackProduct } from './creditPackProduct';
import { aiCreditsWallet, CREDIT_PACK_EXPIRY_MONTHS } from './creditLedger';
import { PREPAID_PACK_PRODUCTS } from '../billing/prepaidPackProducts';

describe('the AI-credit pack product', () => {
  it('sells four packs granting credits one to one with the dollars charged, no bonus', async () => {
    const packs = await creditPackProduct.packs(undefined, {} as never);
    expect(packs.map((p) => [p.amountCents, p.units])).toEqual([[1000, 1000], [2000, 2000], [5000, 5000], [10000, 10000]]);
    expect(new Set(packs.map((p) => p.id)).size).toBe(CREDIT_PACKS.length);
  });

  it('credits the shared wallet as a pack that expires after the pack lifetime', () => {
    expect(creditPackProduct.wallet).toBe(aiCreditsWallet);
    expect(creditPackProduct.grantKind).toBe('pack');
    expect(creditPackProduct.expiryMonths).toBe(CREDIT_PACK_EXPIRY_MONTHS);
  });

  it('is keyed ai-credits:pack:<payment> and returns to the billing page', () => {
    expect(creditPackProduct.creditReference({ checkoutSessionId: 'cs_1', paymentRef: 'pi_9' })).toBe('ai-credits:pack:pi_9');
    const urls = creditPackProduct.returnUrls({} as never, { tenantId: 1, userId: 'u', packId: 'credits-10', appUrl: 'https://app.test' });
    expect(urls.successUrl).toBe('https://app.test/billing?credits={CHECKOUT_SESSION_ID}');
    expect(urls.cancelUrl).toBe('https://app.test/billing?credits=cancelled');
  });

  it('is registered with the other prepaid products, under its own purchase kind', () => {
    expect(PREPAID_PACK_PRODUCTS).toContain(creditPackProduct);
    const kinds = PREPAID_PACK_PRODUCTS.map((p) => p.kind);
    expect(new Set(kinds).size).toBe(kinds.length);
    expect(creditPackProduct.kind).toBe(AI_CREDITS_KIND);
  });
});
