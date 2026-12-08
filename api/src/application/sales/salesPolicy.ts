import { priceForCycle } from '@builderforce/spend-contract';
import { DEFAULT_PRICING_DOCUMENT, pricingSummary, type PublishedPricingContract } from '../tenant/pricingConfiguration';

export interface SalesRuleLike { ruleKey: string; plan: string; billingCycle: string; referralBps: number; salesBps: number }

/** The plan prices a deal is valued at: the `pricing` summary of the PUBLISHED pricing document. */
export type SalesPricing = PublishedPricingContract['pricing'];

/** Prices of an unsaved deployment; callers that hold the database pass the published ones. */
const DEFAULT_SALES_PRICING: SalesPricing = pricingSummary(DEFAULT_PRICING_DOCUMENT);

export function salesDealRevenueCents(plan: string, billingCycle: string, seats?: number, pricing: SalesPricing = DEFAULT_SALES_PRICING): number {
  if (plan === 'teams') {
    const count = Math.max(pricing.teams.minimumSeats, seats ?? pricing.teams.minimumSeats);
    return priceForCycle(billingCycle, pricing.teams.perSeatMonthly, pricing.teams.perSeatYearly) * count * 100;
  }
  return priceForCycle(billingCycle, pricing.pro.monthly, pricing.pro.yearly) * 100;
}

export function commissionPercentToBps(value: unknown): number | null {
  const percent = Number(value);
  return Number.isFinite(percent) && percent >= 0 && percent <= 100 ? Math.round(percent * 100) : null;
}

export function commissionCents(revenueCents: number, basisPoints: number): number {
  return Math.round(revenueCents * basisPoints / 10_000);
}

export function salesRevenueForecast(goalCents: number, rules: SalesRuleLike[], pricing: SalesPricing = DEFAULT_SALES_PRICING) {
  return rules.map((rule) => {
    const dealRevenueCents = salesDealRevenueCents(rule.plan, rule.billingCycle, undefined, pricing);
    return { ruleKey: rule.ruleKey, plan: rule.plan, billingCycle: rule.billingCycle, dealRevenueCents, conversionsRequired: goalCents > 0 ? Math.ceil(goalCents / dealRevenueCents) : 0, referralPercent: rule.referralBps / 100, salesPercent: rule.salesBps / 100, referralCommissionPerConversionCents: commissionCents(dealRevenueCents, rule.referralBps), salesCommissionPerConversionCents: commissionCents(dealRevenueCents, rule.salesBps) };
  });
}
