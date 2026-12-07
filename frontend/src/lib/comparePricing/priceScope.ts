/**
 * What a price table compares: Builderforce against the priced vendors of one
 * arena, or against one vendor. The ONE place `{ arena, competitor }` (a leaf
 * page, an arena tab, the `/pricing` strip, a blog embed) becomes columns, so
 * every surface resolves it identically.
 */
import {
  arenaColumns, arenaForCompetitor, COMPARE_ARENAS, COMPETITOR_SLUG_TO_KEY, type CompetitorCol,
} from '@/lib/content/compare';
import { COMPETITOR_PRICING, type CompetitorPricingRow } from '@builderforce/compare-pricing';

/** `plans` compares subscriptions; `gateway` compares what a gateway charges on top of tokens. */
export type PriceMode = 'plans' | 'gateway';

export interface PriceScopeInput {
  arena?: string;
  /** One vendor, or several vendors of the same arena (a post comparing two editors). */
  competitor?: string | readonly string[];
}

export interface PriceScopeColumn extends CompetitorCol {
  pricing: CompetitorPricingRow;
}

export interface PriceScope {
  arena: string;
  mode: PriceMode;
  columns: PriceScopeColumn[];
}

/** The arena whose rows are gateway rows and whose Builderforce column is the API price card. */
export const GATEWAY_ARENA = 'gateway';

/**
 * The scope for a surface, or `null` when there is nothing to compare: an
 * unknown arena or vendor, or no vendor in scope with a researched price. A
 * vendor with no pricing row is left out rather than shown with invented cells.
 */
export function resolvePriceScope(
  { arena, competitor: named }: PriceScopeInput,
  rows: readonly CompetitorPricingRow[] = COMPETITOR_PRICING,
): PriceScope | null {
  // A vendor is named by its column key (`claudeCode`) or its leaf URL slug
  // (`claude-code`): a blog post writes the slug it links to.
  const keys = (named === undefined ? [] : typeof named === 'string' ? [named] : named)
    .map((name) => COMPETITOR_SLUG_TO_KEY[name] ?? name);
  const spec = arena
    ? COMPARE_ARENAS.find((a) => a.key === arena)
    : keys.length ? arenaForCompetitor(keys[0]!) : undefined;
  if (!spec) return null;
  // Every named vendor must be a column of the one arena, so a typo resolves to nothing.
  const inArena = arenaColumns(spec);
  if (!keys.every((key) => inArena.some((column) => column.key === key))) return null;
  const columns = inArena
    .filter((column) => !keys.length || keys.includes(column.key))
    .flatMap((column) => {
      const pricing = rows.find((row) => row.key === column.key);
      return pricing ? [{ ...column, pricing }] : [];
    });
  if (!columns.length) return null;
  return { arena: spec.key, mode: spec.key === GATEWAY_ARENA ? 'gateway' : 'plans', columns };
}
