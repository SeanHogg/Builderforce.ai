import { formatMoney } from '@/i18n/format';

/**
 * The ONE dollar-figure formatter for LLM spend — every surface that shows "what
 * did this cost" (ticket chip, run drawer, routing analytics) renders through it,
 * so sub-cent spend reads the same everywhere instead of three inline ternaries.
 * The `<` is the same in every catalog the product ships.
 */
export function formatUsdSpend(usd: number): string {
  if (!Number.isFinite(usd) || usd <= 0) return formatMoney(0, 'USD', undefined, { maximumFractionDigits: 0 });
  if (usd < 0.01) return `<${formatMoney(0.01)}`;
  return formatMoney(usd);
}
