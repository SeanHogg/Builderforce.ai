/**
 * THE AI-credit number format, beside the money formatters of `canvasMoney`. Credits are whole
 * units, so they never show a fraction; a missing or non-finite value is an em dash, as
 * `formatCents` renders a price nobody has set. Bound to the active locale by `useMoneyFormat`.
 */
export function formatCredits(credits: number | null | undefined, options: { locale?: string } = {}): string {
  if (credits == null || !Number.isFinite(credits)) return '—';
  return new Intl.NumberFormat(options.locale, { maximumFractionDigits: 0 }).format(Math.round(credits));
}
