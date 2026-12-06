import { describe, expect, it } from 'vitest';
import en from '@/i18n/messages/en.json';
import { realCatalogTranslator } from '@/test/realCatalogTranslations';
import { pricingSchema } from './structured-data';
import { offerInputFromContract } from './pricingOffers';
import { pricingContractFixture } from './pricingContract.fixture';

const names: Record<string, string> = { free: 'Free plan', pro: 'Pro plan', teams: 'Teams plan' };
const nameOf = (tier: string) => names[tier]!;
const hrefOf = (tier: string) => `/go/${tier}`;

type Offer = { name: string; price: string; priceCurrency: string; url: string; eligibleQuantity?: { minValue: number } };
const offersOf = (graph: unknown): Offer[] => {
  const nodes = (graph as { '@graph': Array<Record<string, unknown>> })['@graph'];
  return (nodes.find((node) => node['@type'] === 'Product')!.offers ?? []) as Offer[];
};

describe('offerInputFromContract', () => {
  const contract = pricingContractFixture();

  it('converts the contract cents to the offer price, one offer per contract plan', () => {
    const input = offerInputFromContract(contract, nameOf, hrefOf);
    expect(input.plans.map((plan) => plan.id)).toEqual(contract.plans.map((plan) => plan.tier));
    contract.plans.forEach((plan, index) => {
      expect(input.plans[index]!.monthly).toBeCloseTo(plan.prices.monthlyCents / 100, 5);
      expect(input.plans[index]!.minimumSeats).toBe(plan.prices.minimumSeats);
    });
  });
});

describe('pricingSchema built from the pricing contract', () => {
  const contract = pricingContractFixture();
  const t = realCatalogTranslator(en as Record<string, unknown>)();
  const schema = pricingSchema(t, offerInputFromContract(contract, nameOf, hrefOf));
  const offers = offersOf(schema);

  it('emits an Offer per plan priced from the contract, in the contract currency', () => {
    expect(offers).toHaveLength(contract.plans.length);
    offers.forEach((offer, index) => {
      expect(offer.price).toBe(String(contract.plans[index]!.prices.monthlyCents / 100));
      expect(offer.priceCurrency).toBe('USD');
      expect(offer.name).toBe(nameOf(contract.plans[index]!.tier));
    });
  });

  it('marks a seat minimum above one as an eligible quantity, and only then', () => {
    expect(offers[0]!.eligibleQuantity).toBeUndefined();
    expect(offers[2]!.eligibleQuantity?.minValue).toBe(contract.plans[2]!.prices.minimumSeats);
  });

  it('regression: a changed contract price changes the JSON-LD offer with no other edit', () => {
    const changed = pricingContractFixture();
    changed.plans[1]!.prices.monthlyCents = 4242;
    expect(offersOf(pricingSchema(t, offerInputFromContract(changed, nameOf, hrefOf)))[1]!.price).toBe('42.42');
  });

  it('emits no offers before the contract has loaded', () => {
    expect(offersOf(pricingSchema(t))).toEqual([]);
  });
});
