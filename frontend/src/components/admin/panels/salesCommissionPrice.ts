import { priceForCycle } from '@builderforce/spend-contract';
import type { SalesCommissionRule, SalesPricing } from '@/lib/salesApi';

/** The catalog keys (under `admin.commissionsPanel.price`) a price basis resolves to. */
export type CommissionPriceKey = 'proMonthly' | 'proYearly' | 'seatMonthly' | 'seatYearly';

/**
 * The "price basis" cell of a commission rule: the plan's list price in the pricing currency, the
 * amount formatted by the money primitive and the per-period wording supplied by the catalog.
 */
export function commissionPriceBasis(
  rule: Pick<SalesCommissionRule, 'plan' | 'billingCycle'>,
  pricing: SalesPricing | null,
  money: (value: number, currency?: string) => string,
  phrase: (key: CommissionPriceKey, amount: string) => string,
): string {
  if (!pricing) return '—';
  const cycle = rule.billingCycle;
  if (rule.plan === 'pro') return phrase(PRICE_KEY.pro[cycleKey(cycle)], money(priceForCycle(cycle, pricing.pro.monthly, pricing.pro.yearly), pricing.currency));
  return phrase(PRICE_KEY.seat[cycleKey(cycle)], money(priceForCycle(cycle, pricing.teams.perSeatMonthly, pricing.teams.perSeatYearly), pricing.currency));
}

const PRICE_KEY: Record<'pro' | 'seat', Record<'monthly' | 'yearly', CommissionPriceKey>> = {
  pro: { monthly: 'proMonthly', yearly: 'proYearly' },
  seat: { monthly: 'seatMonthly', yearly: 'seatYearly' },
};

/** Anything that is not `yearly` is billed monthly, the same rule `priceForCycle` applies. */
function cycleKey(cycle: string): 'monthly' | 'yearly' {
  return cycle === 'yearly' ? 'yearly' : 'monthly';
}
