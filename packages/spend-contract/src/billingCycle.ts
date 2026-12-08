/** How a subscription is billed. */
export type BillingCycle = 'monthly' | 'yearly';

/**
 * The ONE place a price is picked by billing cycle. Callers pass both figures
 * (monthly first) and never write the `yearly ? … : …` ternary themselves.
 */
export function priceForCycle(cycle: string, monthly: number, yearly: number): number {
  return cycle === 'yearly' ? yearly : monthly;
}
