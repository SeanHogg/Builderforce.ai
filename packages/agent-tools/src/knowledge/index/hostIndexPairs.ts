/** Which near-duplicate pairs the host index hands out: the floor, the caps, and the pairs that touch the ids a review asks about. */

import type { CooperativeBudget, SimilarPair } from '@seanhogg/builderforce-memory/knowledge';
import { similarPairsInSlices } from './engineSlices.js';
import type { LoadedIndex } from './persistence.js';

/** The Duplication lens's default near-duplicate floor (design: "Consumers"). */
export const NEAR_DUPLICATE_MIN = 0.92;
/** Most pairs one similar-pairs pass returns. */
export const NEAR_DUPLICATE_MAX_PAIRS = 2_000;
/** Most pairs `similar` keeps for any one claim it was asked about (best first). */
export const SIMILAR_PAIRS_PER_ID = 20;

const prefixOf = (id: string): string => id.slice(0, id.indexOf(':') + 1);

/**
 * The pairs of `index` that touch `ids`. The index caps a pass at its best pairs overall, which could be none of ours: take
 * them all, keep the ones that touch the ids asked about, and cap per asked id. No write may run meanwhile.
 */
export async function pairsTouching(index: LoadedIndex, ids: readonly string[], budget: CooperativeBudget): Promise<SimilarPair[]> {
    const wanted = new Set(ids);
    const out: SimilarPair[] = [];
    const perId = new Map<string, number>();
    for (const idPrefix of [...new Set(ids.map(prefixOf))].sort()) {
        const all = await similarPairsInSlices(index, { minSimilarity: NEAR_DUPLICATE_MIN, maxPairs: Number.MAX_SAFE_INTEGER, ...(idPrefix ? { idPrefix } : {}) }, budget);
        for (const p of all) {
            const mine = [p.a, p.b].filter((id) => wanted.has(id));
            if (mine.length === 0 || mine.every((id) => (perId.get(id) ?? 0) >= SIMILAR_PAIRS_PER_ID)) continue;
            for (const id of mine) perId.set(id, (perId.get(id) ?? 0) + 1);
            out.push(p);
        }
    }
    return out.sort((x, y) => (x.a < y.a ? -1 : x.a > y.a ? 1 : x.b < y.b ? -1 : x.b > y.b ? 1 : 0));
}
