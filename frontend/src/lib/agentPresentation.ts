import type { PublishedAgent } from '@/lib/types';
import { formatCents } from '@/lib/canvasMoney';

/**
 * Canonical price label for a published/cloud agent. Single source of truth for
 * the "Free" / "$x" / "$x / unit" rule — previously re-implemented inline in
 * WorkforceAgents and the marketplace. Reads the snake_case row fields.
 */
export function formatAgentPrice(
  a: Pick<PublishedAgent, 'price_cents' | 'pricing_model' | 'price_unit'>
): string {
  if (!a.price_cents) return 'Free';
  const price = formatCents(a.price_cents);
  return a.pricing_model === 'consumption'
    ? `${price}${a.price_unit ? ` / ${a.price_unit}` : ' / unit'}`
    : price;
}
