/**
 * The host index's ONE write path (MEM-09 "Incremental knowledge extraction"): every graph upsert — a review's graph, a
 * seed's chunks — and every removal it carries (a seed's deleted files, a review's unwritten provisional claims, a discarded
 * review's claims) is one revision. A refresh's delta spans several chunks (`seedCode.ts` builds whole areas per graph);
 * writing each to the live engine as it came meant a failure at chunk 2 left chunk 1's rows in the index — a revision that
 * was never complete, which the idle pass would then persist.
 *
 *   1. STAGE ({@link stageCards}): every graph's cards and their signatures are built. It touches neither the engine nor the
 *      records, so the host runs it OUTSIDE the read gate: reads go on meanwhile. A failure here has written nothing.
 *   2. COMMIT ({@link commitCards}), behind the read gate: the engine journals every id the batch will write or remove
 *      (`journal`: one reference per touched card, never a copy of the index). Then every graph's cards are written, slice by
 *      slice, and the removals applied. A failure part-way (an engine write, the embedder it calls, the removal) restores the
 *      journaled cards, so the revision before the commit is what every read sees. Only once every engine change has
 *      succeeded are the host's records (signatures, meta, edges) updated — synchronously, so they are never part-written
 *      and need no copy of their own.
 *
 * The signatures cover what the engine holds, not only what this session wrote: at a load from disk the host records the
 * stored index's signatures from the engine's own `entry(id)` (`recordStoredSignatures`, memory 2026.10.110), so churn
 * counts only the cards a commit really changes, after a load too.
 *
 * THE TRADE-OFF (accepted for all-or-nothing): a seed refresh stages EVERY chunk's graph and cards before the commit, so its
 * peak memory holds the whole refresh's cards at once (before MEM-09, one chunk's); the rollback itself costs only the
 * journal (a reference per touched card). And the commit holds the read gate across ALL chunks' engine slices (it still
 * yields between slices, but reads issued meanwhile wait until the whole batch is in), where it was held per chunk before.
 * What the host RETAINS after the commit is unchanged: one record per node, the meta text clamped to META_TEXT_EXCERPT
 * (#6350; `hostIndex.multiChunkProfile.test.ts`).
 */

import type { IndexDoc, KnowledgeGraph } from '@seanhogg/builderforce-memory/knowledge';
import type { StagedGraph } from './contract.js';
import { buildCards, upsertBudget, upsertInSlices } from './cooperativeUpsert.js';
import { cardSignature, forgetRecords, recordCards, type GraphRecords } from './hostIndexGraph.js';
import type { LoadedIndex } from './persistence.js';

/** What a commit works on: the live engine and the host's records of it. */
export interface CommitTarget {
    engine(): LoadedIndex;
    readonly records: GraphRecords;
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

/** Rethrows `failure` as it is; a rollback that failed too rides along as its `cause` (kept when it already has one). */
function rethrow(failure: unknown, rollback: unknown): never {
    if (failure instanceof Error && failure.cause === undefined) failure.cause = rollback;
    throw failure;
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
    // `journal`/`restore` are optional on the memory `KnowledgeIndex` contract (the shipped engine always has both). An
    // engine without them (a port double) commits forward only: a failure still propagates and the records stay untouched.
    const journal = engine.journal?.([...staged.flatMap((s) => s.cards.map((c) => c.id)), ...removeIds]);
    const between = upsertBudget(pause).pause;
    try {
        for (const s of staged) await upsertInSlices(engine, s.cards, between);
        if (removeIds.length > 0) engine.remove([...removeIds]);
    } catch (e) {
        try {
            if (journal) engine.restore?.(journal);
        } catch (undo) {
            rethrow(e, undo);
        }
        throw e;
    }
    // Every engine change is in: the rest is synchronous and cannot leave a half-applied revision.
    let changed = 0;
    for (const s of staged) changed += recordCards(target.records, s.graph, s.cards, s.signatures);
    if (removeIds.length > 0) forgetRecords(target.records, removeIds);
    return changed + held.length;
}
