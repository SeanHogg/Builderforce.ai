import type { CostClass } from '@/lib/builderforceApi';
import { formatMoney } from '@/i18n/format';

/** CAPEX/OPEX accent tokens — one source of truth for every spine/reconcile surface. */
export const COST_CLASS_COLORS: Record<CostClass, string> = {
  capex: 'var(--coral-bright)', // investment / new value
  opex: 'var(--purple-bright)',  // run / maintain
};

/** Compact USD formatting for cost badges ($0 → $12.3 → $1.2K → $3.40M). */
export function formatUsd(n: number): string {
  if (!Number.isFinite(n) || n <= 0) return formatMoney(0, 'USD', undefined, { maximumFractionDigits: 0 });
  if (n < 1000) {
    const digits = n < 1 ? 2 : n < 100 ? 1 : 0;
    return formatMoney(n, 'USD', undefined, { minimumFractionDigits: digits, maximumFractionDigits: digits });
  }
  const digits = n < 1_000_000 ? 1 : 2;
  return formatMoney(n, 'USD', undefined, { notation: 'compact', minimumFractionDigits: digits, maximumFractionDigits: digits });
}
