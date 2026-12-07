/**
 * The PRICE BOOK port — "what does this model cost per token" — and the id rules every
 * host prices a routed model by. The gateway binds it to its live provider catalog
 * (`api/.../catalogView.ts`); a device binds it to the snapshot shipped in this package
 * (`snapshotPriceBook`), so a figure priced offline and one priced by the ledger read the
 * same ids the same way. A reader of the book never knows which one it holds.
 */

import { rateForInput, type ModelPrice } from './price.js';
import { withPriceTiers } from './priceTiers.js';

export interface PriceBook {
  priceOf(model: string): ModelPrice | undefined;
  /**
   * The LIST price used to value a call someone else paid for (a BYO key's spend, the
   * tokens memory kept off a call): `priceOf`, then a direct-vendor id
   * (`direct/minimax/MiniMax-M2.7`) matched to the catalog's `minimax/minimax-m2.7`.
   * Never used for billing — what the platform charges stays on `priceOf`.
   */
  listPriceOf?(model: string): ModelPrice | undefined;
}

/** A routed id's route prefixes: an OpenRouter connection, and a direct-vendor (BYO) route. */
export type RoutePrefix = 'openrouter/' | 'direct/';

/** THE prefix strip: `model` without its route prefix, or `undefined` when it does not carry that prefix. */
export function withoutRoutePrefix(model: string, prefix: RoutePrefix): string | undefined {
  return model.startsWith(prefix) ? model.slice(prefix.length) : undefined;
}

/** The catalog id a direct-vendor route names (`direct/<vendor>/<model>` → `<vendor>/<model>`,
 *  lower-cased as the catalog stores it), or `undefined` for any other id. */
export function directCatalogId(model: string): string | undefined {
  return withoutRoutePrefix(model, 'direct/')?.toLowerCase();
}

/**
 * The id the provider catalog prices a routed model under. A registered OpenRouter
 * connection routes as `openrouter/<org>/<model>` while the catalog stores the bare
 * `<org>/<model>`. Every other id is looked up verbatim — the SAME rule the ledger has
 * always priced by, so routing and billing never disagree on what a model costs.
 */
export function catalogPriceId(model: string): string {
  return withoutRoutePrefix(model, 'openrouter/') ?? model;
}

/** A book's list price for `model` (see `PriceBook.listPriceOf`). */
export function listPriceOf(book: PriceBook, model: string): ModelPrice | undefined {
  return book.listPriceOf ? book.listPriceOf(model) : book.priceOf(model);
}

/**
 * THE price lookup for a routed model, whoever funds the call: the book's `priceOf`, then
 * a direct-vendor id (`direct/qwen/qwen4-35b-a3b` → `qwen/qwen4-35b-a3b`), carrying the
 * model's long-context tiers. Router, ledger and run budget all read prices through here,
 * so what a call was expected to cost and what it is recorded as costing cannot drift.
 */
export function tieredPriceOf(book: PriceBook, model: string): ModelPrice | undefined {
  const flat = listPriceOf(book, model);
  return flat ? withPriceTiers(model, flat) : undefined;
}

/**
 * The per-token rates ONE call bills at: {@link tieredPriceOf} resolved at the call's
 * prompt size (a request past a long-context boundary bills wholly at the higher tier).
 * `undefined` when the book prices no such model — unknown, never zero.
 */
export function priceForUsage(
  book: PriceBook,
  model: string,
  usage: { promptTokens: number },
): { input: number; output: number } | undefined {
  const price = tieredPriceOf(book, model);
  if (!price) return undefined;
  const { input, output } = rateForInput(price, usage.promptTokens);
  return { input, output }; // the rate only — never the tier table `rateForInput` may carry along
}

/** A book that knows no prices — routing degrades to tier order. */
export const EMPTY_PRICE_BOOK: PriceBook = { priceOf: () => undefined };

/** A book over `(catalog id, price)` pairs, with the id rules above. Pure. */
export function priceBookFromPrices(prices: Iterable<readonly [string, ModelPrice]>): PriceBook {
  const byId = new Map<string, ModelPrice>();
  const byLowerId = new Map<string, ModelPrice>();
  for (const [id, price] of prices) {
    byId.set(id, price);
    byLowerId.set(id.toLowerCase(), price);
  }
  const priceOf = (model: string) => byId.get(catalogPriceId(model));
  return {
    priceOf,
    listPriceOf: (model) => {
      const direct = directCatalogId(model);
      return priceOf(model) ?? (direct ? byLowerId.get(direct) : undefined);
    },
  };
}
