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
  const yearly = rule.billingCycle === 'yearly';
  if (rule.plan === 'pro') return phrase(yearly ? 'proYearly' : 'proMonthly', money(yearly ? pricing.pro.yearly : pricing.pro.monthly, pricing.currency));
  return phrase(yearly ? 'seatYearly' : 'seatMonthly', money(yearly ? pricing.teams.perSeatYearly : pricing.teams.perSeatMonthly, pricing.currency));
}
