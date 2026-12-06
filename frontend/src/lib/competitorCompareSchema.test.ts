import { describe, expect, it } from 'vitest';
import en from '@/i18n/messages/en.json';
import { realCatalogTranslator } from '@/test/realCatalogTranslations';
import { COMPETITOR_SEO } from './content/compare';
import { offerInputFromContract } from './pricingOffers';
import { pricingContractFixture } from './pricingContract.fixture';
import { competitorCompareSchema } from './structured-data';

const t = realCatalogTranslator(en as Record<string, unknown>)();
const seo = COMPETITOR_SEO.lovable!;
const names: Record<string, string> = { free: 'Free plan', pro: 'Pro plan', teams: 'Teams plan' };

type Offer = { name?: string; price: string; priceCurrency: string; url?: string };
const offersOf = (schema: unknown): Offer | Offer[] => {
  const graph = (schema as { '@graph': Array<Record<string, unknown>> })['@graph'];
  return graph.find((node) => node['@type'] === 'SoftwareApplication')!.offers as Offer | Offer[];
};

describe('competitorCompareSchema offers', () => {
  const contract = pricingContractFixture();
  const pricing = offerInputFromContract(contract, (tier) => names[tier]!, () => '/pricing');

  it('emits one Builderforce Offer per contract plan, priced from the contract', () => {
    const offers = offersOf(competitorCompareSchema(t, seo, pricing)) as Offer[];
    expect(offers).toHaveLength(contract.plans.length);
    offers.forEach((offer, index) => {
      expect(offer.price).toBe(String(contract.plans[index]!.prices.monthlyCents / 100));
      expect(offer.priceCurrency).toBe('USD');
      expect(offer.name).toBe(names[contract.plans[index]!.tier]);
    });
  });

  it('regression: a changed contract price changes the Offer with no other edit', () => {
    const changed = pricingContractFixture();
    changed.plans.find((plan) => plan.tier === 'pro')!.prices.monthlyCents = 4242;
    const offers = offersOf(competitorCompareSchema(t, seo, offerInputFromContract(changed, (tier) => names[tier]!, () => '/pricing'))) as Offer[];
    expect(offers.find((offer) => offer.name === 'Pro plan')!.price).toBe('42.42');
  });

  it('regression: before the contract loads the schema keeps its original single free Offer', () => {
    expect(offersOf(competitorCompareSchema(t, seo))).toEqual({ '@type': 'Offer', price: '0', priceCurrency: 'USD' });
  });

  it('never emits a competitor price as structured data', () => {
    const json = JSON.stringify(competitorCompareSchema(t, seo, pricing));
    // The only Offers are Builderforce's, one per contract plan.
    expect(json.match(/"@type":"Offer"/g)).toHaveLength(contract.plans.length);
    expect(json).not.toContain('https://lovable');
  });
});
