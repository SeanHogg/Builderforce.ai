/**
 * The host index's ONE write path (MEM-09 "Incremental knowledge extraction"): every graph upsert — a review's graph, a
 * seed's chunks — is one revision. A refresh's delta spans several chunks (`seedCode.ts` builds whole areas per graph);
 * writing each to the live engine as it came meant a failure at chunk 2 left chunk 1's rows in the index — a revision that
 * was never complete, which the idle pass would then persist.
 *
 *   1. STAGE ({@link stageCards}): every graph's cards and their signatures are built. It touches neither the engine nor the
 *      records, so the host runs it OUTSIDE the read gate: reads go on meanwhile. A failure here has written nothing.
 *   2. COMMIT ({@link commitCards}), behind the read gate: when the batch would change the engine — a card it lacks, a card
 *      whose text hash or keys differ from what it holds, or a removal it holds — its serialized state is kept. Then every
 *      graph's cards are written to the engine, slice by slice. A failure part-way (an engine write, the embedder it calls)
 *      reloads the kept state, so the revision before the write is what every read sees. Only once every engine write has
 *      succeeded are the removals applied and the host's records (signatures, meta, edges) updated — synchronously, so they
 *      are never part-written and need no copy of their own.
 *
 * A batch whose every card the engine already holds with the same text hash and keys, and that removes nothing, writes
 * nothing to the engine (the engine skips an unchanged card and re-sets the same keys), so it keeps no engine state: the
 * re-seed of an unchanged tree costs no serialize.
 *
 * The signatures cover what the engine holds, not only what this session wrote: at a load from disk the host records the
 * stored index's signatures from the engine's own `entry(id)` (its stored hash and canonical keys, memory 2026.10.110;
 * `recordStoredSignatures`), so the first commit after a load that changes nothing keeps no engine state either.
 *
 * THE TRADE-OFF (accepted for all-or-nothing): a seed refresh stages EVERY chunk's graph and cards before the commit, so its
 * peak memory holds the whole refresh's cards at once (before MEM-09, one chunk's), plus — for a batch that changes
 * something — one serialized copy of the index for the rollback. And the commit holds the read gate across ALL chunks'
 * engine slices (it still yields between slices, but reads issued meanwhile wait until the whole batch is in), where it was
 * held per chunk before. What the host RETAINS after the commit is unchanged: one record per node, the meta text clamped
 * to META_TEXT_EXCERPT (#6350; `hostIndex.multiChunkProfile.test.ts`).
 */

import type { IndexDoc, KnowledgeGraph } from '@seanhogg/builderforce-memory/knowledge';
import type { StagedGraph } from './contract.js';
import { buildCards, upsertBudget, upsertInSlices } from './cooperativeUpsert.js';
import { cardSignature, forgetRecords, recordCards, type GraphRecords } from './hostIndexGraph.js';
import type { LoadedIndex } from './persistence.js';

/** What a commit works on: the live engine, the host's records of it, and how to reload the engine from a kept state. */
export interface CommitTarget {
    engine(): LoadedIndex;
    readonly records: GraphRecords;
    /** Replaces the live engine with `bytes` loaded under the embedder bound now. */
    reload(bytes: Uint8Array): void;
}

/** One graph's built cards, with each card's {@link cardSignature}. */
export interface StagedCards {
    graph: KnowledgeGraph;
    cards: IndexDoc[];
    signatures: string[];
}

/** Step 1: every graph's cards, yielding through `pause` (the host's injected yield, if any). Touches no engine or record. */
export async function stageCards(batch: readonly StagedGraph[], pause: (() => Promise<void>) | undefined): Promise<StagedCards[]> {
    const budget = upsertBudget(pause);
    const staged: StagedCards[] = [];
    for (const { graph, extraKeys } of batch) {
        const cards = await buildCards(graph, extraKeys, budget);
        staged.push({ graph, cards, signatures: cards.map(cardSignature) });
    }
    return staged;
}

/** Whether writing `staged` and removing `held` (removals the engine holds) would change what `engine` holds. */
function changesEngine(engine: LoadedIndex, records: GraphRecords, staged: readonly StagedCards[], held: readonly string[]): boolean {
    return held.length > 0 || staged.some((s) => s.cards.some((c, i) => !engine.has(c.id) || records.hashes.get(c.id) !== s.signatures[i]));
}

/**
 * Step 2, behind the read gate: writes `staged` and removes `removeIds` all-or-nothing (see the file header). Returns the
 * churn the commit added: the cards whose signature changed plus the removals the engine held. On failure the engine is back
 * at the revision before the call, the records were never touched, and the error propagates as it is.
 */
export async function commitCards(
    target: CommitTarget,
    staged: readonly StagedCards[],
    removeIds: readonly string[],
    pause: (() => Promise<void>) | undefined,
): Promise<number> {
    const engine = target.engine();
    const held = removeIds.filter((id) => engine.has(id));
    const kept = changesEngine(engine, target.records, staged, held) ? engine.serialize() : undefined;
    const between = upsertBudget(pause).pause;
    try {
        for (const s of staged) await upsertInSlices(engine, s.cards, between);
    } catch (e) {
        if (kept) target.reload(kept);
        throw e;
    }
    // Every engine write is in: the rest is synchronous and cannot leave a half-applied revision.
    let changed = 0;
    for (const s of staged) changed += recordCards(target.records, s.graph, s.cards, s.signatures);
    if (removeIds.length > 0) {
        engine.remove([...removeIds]);
        forgetRecords(target.records, removeIds);
    }
    return changed + held.length;
}
