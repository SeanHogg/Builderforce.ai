/**
 * The engine's long calls, in slices (OWN-G042): a large index is loaded, read whole, compacted and searched without holding
 * the host's thread. The memory package takes the budget from the release after 2026.10.112 on; an earlier one ignores the
 * budget of `compact` and `search`, and has only the synchronous form of the others, which are then used as they are.
 */

import * as memory from '@seanhogg/builderforce-memory/knowledge';
import type { CooperativeBudget, EmbedderPort, IndexHit } from '@seanhogg/builderforce-memory/knowledge';
import type { LoadedIndex } from './persistence.js';

type LoadInSlices = (bytes: Uint8Array, embedder: EmbedderPort | undefined, budget: CooperativeBudget) => Promise<LoadedIndex>;

/** What the engine takes and has besides `LoadedIndex` once it can pause. */
interface SlicedEngine {
    digestCooperative?(budget: CooperativeBudget): Promise<string>;
    serializeCooperative?(budget: CooperativeBudget): Promise<Uint8Array>;
}

/** The serialized index in `bytes`, bound to `embedder`. Rejects when they are not one. */
export async function loadInSlices(bytes: Uint8Array, embedder: EmbedderPort | undefined, budget: CooperativeBudget): Promise<LoadedIndex> {
    // Asked with `in`: the package may not have the name.
    if (!('loadKnowledgeIndexCooperative' in memory)) return memory.loadKnowledgeIndex(bytes, embedder);
    return (memory as unknown as { loadKnowledgeIndexCooperative: LoadInSlices }).loadKnowledgeIndexCooperative(bytes, embedder, budget);
}

/** `index.digest()`. No write may run meanwhile. */
export async function digestInSlices(index: LoadedIndex, budget: CooperativeBudget): Promise<string> {
    return await (index as SlicedEngine).digestCooperative?.(budget) ?? index.digest();
}

/** `index.serialize()`. No write may run meanwhile. */
export async function serializeInSlices(index: LoadedIndex, budget: CooperativeBudget): Promise<Uint8Array> {
    return await (index as SlicedEngine).serializeCooperative?.(budget) ?? index.serialize();
}

export function compactInSlices(index: LoadedIndex, budget: CooperativeBudget): Promise<void> {
    const engine: { compact(budget?: CooperativeBudget): Promise<void> } = index;
    return engine.compact(budget);
}

export function searchInSlices(index: LoadedIndex, q: string, k: number, budget: CooperativeBudget): Promise<IndexHit[]> {
    const opts = { k, budget };
    return index.search(q, opts);
}
