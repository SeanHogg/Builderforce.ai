import type { PlanTier } from '@builderforce/spend-contract';
import { BRAND } from './content/brand';
import { PRICING_CONTRACT_CURRENCY, type PricingContract } from './pricingContract';

/** The shape `pricingSchema` (structured-data) turns into schema.org Offers. */
export interface PricingOfferInput {
  currency: string;
  plans: Array<{ id: PlanTier; name: string; monthly: number; minimumSeats: number; ctaHref: string }>;
}

/**
 * JSON-LD offers from the SAME `GET /api/pricing` document the comparison table
 * renders, so a search result and the page can never quote different prices.
 * Names and links are supplied by the caller (they are copy, not contract).
 */
export function offerInputFromContract(
  contract: PricingContract,
  nameOf: (tier: PlanTier) => string,
  ctaHrefOf: (tier: PlanTier) => string,
): PricingOfferInput {
  return {
    currency: PRICING_CONTRACT_CURRENCY,
    plans: contract.plans.map((plan) => ({
      id: plan.tier,
      name: nameOf(plan.tier),
      monthly: plan.prices.monthlyCents / 100,
      minimumSeats: plan.prices.minimumSeats,
      ctaHref: ctaHrefOf(plan.tier),
    })),
  };
}

/** One schema.org Offer per plan of a pricing input: the rows `pricingSchema` and `competitorCompareSchema` both emit. */
export function planOffers(pricing: PricingOfferInput) {
  return pricing.plans.map((plan) => ({
    '@type': 'Offer',
    name: plan.name,
    price: String(plan.monthly),
    priceCurrency: pricing.currency,
    url: `${BRAND.url}${plan.ctaHref}`,
    ...(plan.minimumSeats > 1 ? { eligibleQuantity: { '@type': 'QuantitativeValue', minValue: plan.minimumSeats } } : {}),
  }));
}
