/**
 * The currency an object states, defaulting to the platform's. Declared once so a quote, a trial, a plan and the prospect's view
 * of them all render the same deal in the same currency. A side-effect-free leaf: the sell-motion spec module registers a
 * vocabulary on import, and a view that only needs this must not pull that in.
 */
export const currencyOf = (data: Record<string, unknown>): string => {
  const code = String(data.currency ?? '').trim().toUpperCase();
  return /^[A-Z]{3}$/.test(code) ? code : 'USD';
};
