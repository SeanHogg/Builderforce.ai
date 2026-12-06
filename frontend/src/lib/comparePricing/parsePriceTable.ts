import { resolvePriceScope, type PriceScopeInput } from './priceScope';

/**
 * The body of a ```bf-price-table block in a blog post:
 * `{"arena":"builders"}`, `{"competitor":"lovable"}` or both
 * (`{"arena":"gateway","competitor":"requesty"}`). Data, never markup.
 *
 * Returns `null` for anything that is not valid JSON, names something that is
 * not a string, or resolves to no priced vendor, so a typo in a post falls
 * through to a visible code block instead of an empty hole in the article.
 */
export function parsePriceTable(source: string): PriceScopeInput | null {
  let raw: unknown;
  try {
    raw = JSON.parse(source);
  } catch {
    return null;
  }
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const { arena, competitor } = raw as Record<string, unknown>;
  if (arena !== undefined && typeof arena !== 'string') return null;
  if (competitor !== undefined && typeof competitor !== 'string') return null;
  const spec: PriceScopeInput = { arena, competitor };
  return resolvePriceScope(spec) ? spec : null;
}
