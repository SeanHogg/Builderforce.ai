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
 *      (`journal`: each touched card's prior entry, with a copy of its keys — never a copy of the index; the entries the
 *      commit replaces stay alive until it ends). Then every graph's cards are written, slice by slice, and the removals
 *      applied. A failure part-way (an engine write, the embedder it calls, the removal) restores the journaled cards, so the
 *      revision before the commit is what every read sees. Only once every engine change has succeeded are the host's
 *      records (signatures, meta, edges) updated — synchronously, so they are never part-written and need no copy of their
 *      own. A batch that stages no card and removes nothing journals nothing and touches no engine; an edge-only graph in it
 *      (no node, so no card) still has its edges recorded, as it would beside carded graphs (G128).
 *
 * If the rollback fails too, the engine holds a half revision no read may see: the target {@link CommitTarget.discard}s it
 * (the host drops the live engine and its records, so the next use reloads the last persisted revision), and the error
 * carries both failures ({@link rethrow}).
 *
 * The signatures cover what the engine holds, not only what this session wrote: at a load from disk the host records the
 * stored index's signatures from the engine's own `entry(id)` (`recordStoredSignatures`, memory 2026.10.110), so churn
 * counts only the cards a commit really changes, after a load too.
 *
 * THE TRADE-OFF (accepted for all-or-nothing): a seed refresh stages EVERY chunk's graph and cards before the commit, so its
 * peak memory holds the whole refresh's cards at once (before MEM-09, one chunk's); the rollback itself costs only the
 * journal (each touched card's prior entry and a copy of its keys, held until the commit ends). And the commit holds the
 * read gate across ALL chunks' engine slices (it still yields between slices, but reads issued meanwhile wait until the
 * whole batch is in), where it was held per chunk before. What the host RETAINS after the commit is unchanged: one record
 * per node, the meta text clamped to META_TEXT_EXCERPT (#6350; `hostIndex.multiChunkProfile.test.ts`).
 */

import type { IndexDoc, KnowledgeGraph } from '@seanhogg/builderforce-memory/knowledge';
import type { StagedGraph } from './contract.js';
import { buildCards, upsertBudget, upsertInSlices, yieldIfSpent, type UpsertBudget, type UpsertPacing } from './cooperativeUpsert.js';
import { cardSignature, forgetRecords, recordCards, type GraphRecords } from './hostIndexGraph.js';
import type { LoadedIndex } from './persistence.js';

/** What a commit works on: the live engine and the host's records of it. */
export interface CommitTarget {
    engine(): LoadedIndex;
    readonly records: GraphRecords;
    /**
     * A failed commit's rollback failed too: the engine holds a half revision. Drop it and its records, synchronously, before
     * the error leaves the commit (nothing may read or persist it).
     */
    discard(): void;
    /** The cards the commit changed, once the engine holds them: `next` is what the engine was given. */
    changed?(next: IndexDoc[]): void;
}

/** One graph's built cards, with each card's {@link cardSignature}. */
export interface StagedCards {
    graph: KnowledgeGraph;
    cards: IndexDoc[];
    signatures: string[];
}

/** Each card's {@link cardSignature} (a hash of its keys), a turn given whenever the running slice is spent. */
async function signCards(cards: readonly IndexDoc[], budget: UpsertBudget): Promise<string[]> {
    const signatures: string[] = [];
    for (const card of cards) {
        signatures.push(cardSignature(card));
        if (budget.timed && budget.due()) await budget.pause();
    }
    return signatures;
}

/** Step 1: every graph's cards and signatures, yielding as `pacing` says. Touches no engine or record. */
export async function stageCards(batch: readonly StagedGraph[], pacing: UpsertPacing): Promise<StagedCards[]> {
    const budget = upsertBudget(pacing);
    const staged: StagedCards[] = [];
    for (const { graph, extraKeys } of batch) {
        const cards = await buildCards(graph, extraKeys, budget);
        staged.push({ graph, cards, signatures: await signCards(cards, budget) });
    }
    return staged;
}

/**
 * Throws `failure` with the rollback's error as its `cause`. When that cannot be attached (the failure is not an Error, already
 * has a cause, or is frozen), throws a new Error whose `cause` is `{ failure, rollback }` instead: the rollback's error is
 * never lost.
 */
export function rethrow(failure: unknown, rollback: unknown): never {
    if (failure instanceof Error && failure.cause === undefined) {
        try {
            failure.cause = rollback;
        } catch {
            // Frozen (module code is strict): wrapped below.
        }
        if (failure.cause === rollback) throw failure;
    }
    const message = failure instanceof Error ? failure.message : String(failure);
    throw new Error(`knowledge index: a commit failed and its rollback failed too: ${message}`, { cause: { failure, rollback } });
}

/**
 * Step 2, behind the read gate: writes `staged` and removes `removeIds` all-or-nothing (see the file header). Returns the
 * churn the commit added: the cards whose signature changed plus the removals the engine held. On failure the engine is back
 * at the revision before the call, the records were never touched, and the error propagates as it is — unless the rollback
 * failed too, when the target is {@link CommitTarget.discard}ed and the error carries both ({@link rethrow}).
 */
export async function commitCards(
    target: CommitTarget,
    staged: readonly StagedCards[],
    removeIds: readonly string[],
    pacing: UpsertPacing,
): Promise<number> {
    const touched = [...staged.flatMap((s) => s.cards.map((c) => c.id)), ...removeIds];
    // No card staged and nothing removed: no engine change, nothing to journal. A graph with no node can still carry edges:
    // they are recorded exactly as when the same graph is batched with carded ones (below), so a graph's edges never depend
    // on what it was committed with. No card ⇒ no churn.
    if (touched.length === 0) {
        for (const s of staged) recordCards(target.records, s.graph, s.cards, s.signatures);
        return 0;
    }
    const budget = upsertBudget(pacing);
    const engine = target.engine();
    const held = removeIds.filter((id) => engine.has(id));
    const journal = engine.journal(touched);
    try {
        for (const s of staged) {
            await yieldIfSpent(budget);
            await upsertInSlices(engine, s.cards, budget.pause);
        }
        await yieldIfSpent(budget);
        if (removeIds.length > 0) engine.remove([...removeIds]);
    } catch (e) {
        try {
            engine.restore(journal);
        } catch (undo) {
            target.discard();
            rethrow(e, undo);
        }
        throw e;
    }
    // Every engine change is in: the rest is synchronous and cannot leave a half-applied revision.
    target.changed?.(staged.flatMap((s) => s.cards.filter((c, i) => target.records.hashes.get(c.id) !== s.signatures[i])));
    let changed = 0;
    for (const s of staged) changed += recordCards(target.records, s.graph, s.cards, s.signatures);
    if (removeIds.length > 0) forgetRecords(target.records, removeIds);
    return changed + held.length;
}
