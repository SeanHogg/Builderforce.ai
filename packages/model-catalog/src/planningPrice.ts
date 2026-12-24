/**
 * PLANNING PRICES — the one catalog-backed $/1M figure a back-of-envelope estimate reads.
 *
 * A calculator ("what does an agent workforce cost per month") or a pre-run forecast has no
 * resolved model to price: it prices a CLASS of work (frontier, mid, budget). Each class names
 * a reference model, and its price is read from the same price book the ledger and router use,
 * so a published rate change reaches the estimates with the next snapshot instead of leaving a
 * second, hand-typed table to rot. Agent traffic is input-heavy, so the blend weights the
 * prompt side. Pure; reads the bundled snapshot unless a book is given.
 */

import { ANTHROPIC_RELEASES } from './anthropic.js';
import { perTokenToPerMillion } from './price.js';
import { tieredPriceOf, type PriceBook } from './priceBook.js';
import { snapshotPriceBook } from './snapshotPriceBook.js';

/** The classes of work an estimate prices. */
export type PlanningClass = 'frontier' | 'mid' | 'budget';

/** Catalog ids of the model each class is priced at. */
export const PLANNING_REFERENCE_MODELS: Readonly<Record<PlanningClass, string>> = Object.freeze({
  frontier: `anthropic/claude-opus-${ANTHROPIC_RELEASES.opus[0]}`,
  mid: `anthropic/claude-sonnet-${ANTHROPIC_RELEASES.sonnet[0]}`,
  budget: `anthropic/claude-haiku-${ANTHROPIC_RELEASES.haiku[0]}`,
});

/** Share of an estimate's tokens that are prompt (the rest are completion). */
export const PLANNING_INPUT_SHARE = 0.75;

/** USD per 1M blended prompt+completion tokens for `model`; 0 when the book does not price it. */
export function blendedPerMillion(model: string, book: PriceBook = snapshotPriceBook()): number {
  const price = tieredPriceOf(book, model);
  if (!price) return 0;
  return perTokenToPerMillion(price.input * PLANNING_INPUT_SHARE + price.output * (1 - PLANNING_INPUT_SHARE));
}

/** USD per 1M blended tokens for a class of work, from the catalog's reference model. */
export function planningPerMillion(cls: PlanningClass, book: PriceBook = snapshotPriceBook()): number {
  return blendedPerMillion(PLANNING_REFERENCE_MODELS[cls], book);
}
