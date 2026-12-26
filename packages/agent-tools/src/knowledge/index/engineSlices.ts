/**
 * The engine's long calls, in slices (OWN-G042): a large index is loaded, read whole, compacted and searched without holding
 * the host's thread.
 */

import { loadKnowledgeIndexCooperative as loadInSlices } from '@seanhogg/builderforce-memory/knowledge';
import type { CooperativeBudget, IndexHit, IndexTier, SimilarPair } from '@seanhogg/builderforce-memory/knowledge';
import type { LoadedIndex } from './persistence.js';

export { loadInSlices };

type SimilarPairsOptions = Parameters<LoadedIndex['similarPairs']>[0];

/** `index.digest()`. No write may run meanwhile. */
export async function digestInSlices(index: LoadedIndex, budget: CooperativeBudget): Promise<string> {
    return index.digestCooperative(budget);
}

/** `index.serialize()`. No write may run meanwhile. */
export async function serializeInSlices(index: LoadedIndex, budget: CooperativeBudget): Promise<Uint8Array> {
    return index.serializeCooperative(budget);
}

/** `index.similarPairs(opts)`. No write may run meanwhile. */
export async function similarPairsInSlices(index: LoadedIndex, opts: SimilarPairsOptions, budget: CooperativeBudget): Promise<SimilarPair[]> {
    return index.similarPairsCooperative(opts, budget);
}

/**
 * `next` is about to replace `live`: it takes the lexical terms `live` has built, so the first search on it does not build them
 * again. Behind the read gate; a search that a timed-out drain left running on `live` goes on with the terms it began with.
 */
export function takeTerms(next: LoadedIndex, live: LoadedIndex | undefined): void {
    if (live) next.takeTermsFrom(live);
}

export function compactInSlices(index: LoadedIndex, budget: CooperativeBudget): Promise<void> {
    return index.compact(budget);
}

/** `tiers`: only these; default all the index has. */
export function searchInSlices(index: LoadedIndex, q: string, k: number, budget: CooperativeBudget, tiers?: IndexTier[]): Promise<IndexHit[]> {
    const opts = { k, budget, ...(tiers ? { tiers } : {}) };
    return index.search(q, opts);
}
