/**
 * One root's knowledge index on a host (docs/done/2026-11.md, deterministic knowledge index archive,
 * "Where it runs", "Sequence") — the editor and on-prem both hold theirs through this,
 * with their own files, embedders and idle scheduler injected:
 *
 *   - LAZY: nothing is read until the first call; then the stored index is loaded bound to
 *     the warm embedder (or none), and the host's `seed` runs in the background;
 *   - UPSERT: `toCards(graph)` → `upsert` (unchanged hashes are skipped by the engine), cooperatively (`cooperativeUpsert.ts`),
 *     as ONE revision (`hostIndexCommit.ts`): the cards are staged while reads go on, then committed behind the read gate
 *     (`readGate.ts`) — reads wait for the commit and it waits for the reads already running — and a commit that fails part-way
 *     restores the revision before it, so none sees a half-written index; the graph's edges are kept for one-hop recall expansion;
 *   - IDLE (`hostIndexUpkeep.ts`): follows the embedder, compacts, saves, and has missing vectors made. Queries wait only for a
 *     swap or a compaction (behind the read gate), never for the idle schedule, an embedding of the whole index or the write;
 *   - a write nothing re-derives (a review's graph, a review's retire) is acknowledged only where it can be persisted: on a
 *     stand-in for an unreadable file it first retires the stand-in if the file reads now, else it is refused
 *     ({@link HostIndex.persistable}) — the seed's own writes are re-derived by every load, so the stand-in still takes them.
 */

import {
    createKnowledgeIndex,
    type IndexDoc, type IndexHit, type IndexTier, type KnowledgeGraph, type SimilarPair,
} from '@seanhogg/builderforce-memory/knowledge';
import { createTimeBudget } from '../timeBudgetedYield.js';
import type { HostKnowledgeIndexCore, Recall, StagedGraph } from './contract.js';
import { upsertBudget, type UpsertBudget } from './cooperativeUpsert.js';
import { commitCards, stageCards, type CommitTarget } from './hostIndexCommit.js';
import { lacksVectors } from './embedderRebuild.js';
import { isFileRefusal } from './embeddingRefused.js';
import { compactInSlices, digestInSlices, searchInSlices, similarPairsInSlices } from './engineSlices.js';
import { guardedSink } from './guardedSink.js';
import { cardsOfFiles, clearRecords, forgetRecords, recalledHits, recordStoredSignatures, type GraphRecords } from './hostIndexGraph.js';
import type { HostIndexOptions } from './hostIndexOptions.js';
import { NEAR_DUPLICATE_MAX_PAIRS, NEAR_DUPLICATE_MIN, pairsTouching } from './hostIndexPairs.js';
import { PersistedIndexStore } from './hostIndexStore.js';
import { HostIndexUpkeep, type LiveEngine } from './hostIndexUpkeep.js';
import type { LoadedIndex } from './persistence.js';
import { ReadGate } from './readGate.js';
import { SeedRunner } from './seedRunner.js';

export type { HostIndexOptions } from './hostIndexOptions.js';
export { META_TEXT_EXCERPT } from './hostIndexGraph.js';
export { NEAR_DUPLICATE_MAX_PAIRS, NEAR_DUPLICATE_MIN, SIMILAR_PAIRS_PER_ID } from './hostIndexPairs.js';
export { COMPACT_CHURN } from './hostIndexUpkeep.js';

const NEAR_DUPLICATES = { minSimilarity: NEAR_DUPLICATE_MIN, maxPairs: NEAR_DUPLICATE_MAX_PAIRS, idPrefix: 'src:' };

class HostIndex implements HostKnowledgeIndexCore, LiveEngine {
    index: LoadedIndex | undefined;
    bound: string | undefined;
    unembedded = false;
    churn = 0;
    private loading: Promise<void> | undefined;
    /** The file and whether the engine may be saved over it (`hostIndexStore.ts`); the seed, never two at once (`seedRunner.ts`). */
    private readonly store: PersistedIndexStore;
    private readonly seeds: SeedRunner | undefined;
    private readonly upkeep: HostIndexUpkeep;
    private readonly pacing: UpsertBudget;
    /** The host's sink, which this index never lets stop it. */
    private readonly report: (e: unknown) => void;
    private chain: Promise<unknown> = Promise.resolve();
    private readonly hashes: GraphRecords['hashes'] = new Map();
    private readonly meta: GraphRecords['meta'] = new Map();
    private readonly adjacency: GraphRecords['adjacency'] = new Map();
    private readonly records: GraphRecords = { hashes: this.hashes, meta: this.meta, adjacency: this.adjacency };
    private nearDup: SimilarPair[] | undefined;
    /** The {@link nearDuplicatesCooperative} pass under way. */
    private pairing: Promise<SimilarPair[] | undefined> | undefined;
    private mutating = false;
    /** Every engine mutation (upsert slices, removes, `similar`'s cards, the idle pass's compaction) and every swap of the engine runs behind this, after running reads drain ({@link read}). */
    private readonly gate: ReadGate;
    /**
     * Cards `similar` added for a review's new claims before the graph (and so a node) backs them. They answer no search and
     * are never persisted; the next graph upsert (or {@link discardProvisional}) drops the ones it does not hold — so a review
     * that stopped before writing leaves nothing behind. Only cards `similar` ADDED are tracked here: a claim an earlier run
     * already indexed is an ordinary card.
     */
    private readonly provisional = new Set<string>();

    constructor(private readonly o: HostIndexOptions) {
        this.report = guardedSink(o.onError && ((e) => o.onError!(e)));
        this.gate = new ReadGate({ ...o.readDrain, onDrainTimeout: this.report });
        this.store = new PersistedIndexStore(o.files, o.path, this.report, o.olderPaths);
        this.upkeep = new HostIndexUpkeep(o, {
            live: this, store: this.store, records: this.records, gate: this.gate, provisional: this.provisional,
            exclusive: (work) => this.exclusive(work), dropEngine: () => this.dropEngine(), report: this.report,
        });
        this.pacing = upsertBudget(o.pause);
        this.seeds = o.seed && new SeedRunner(() => o.seed!(this), this.report);
    }

    get rootId(): string {
        return this.o.rootId;
    }

    /** Loaded (resolves to nothing: the idle pass may rebind `this.index`). A failed load is not cached: the next use loads again. */
    private ready(): Promise<void> {
        if (this.loading) return this.loading;
        const loading = (this.loading = this.load());
        loading.catch(() => { if (this.loading === loading) this.loading = undefined; });
        return loading;
    }

    /** Publishes `this.index` only once WHOLE (stored signatures recorded): no waiter ever meets a part-loaded engine. */
    private async load(): Promise<void> {
        const embedder = await this.upkeep.warmEmbedder();
        clearRecords(this.records);
        const stored = await this.store.load(embedder, createTimeBudget());
        const index = stored ?? createKnowledgeIndex({ ...(embedder ? { embedder } : {}), ...(this.o.params ? { params: this.o.params } : {}) });
        // What the stored index holds, so churn after the load counts only real changes (`hostIndexCommit.ts`). Cooperatively.
        if (stored) await recordStoredSignatures(this.records, stored, upsertBudget(this.o.pause));
        if (stored) await this.upkeep.loaded(stored, embedder);
        this.index = index;
        this.bound = embedder?.fingerprint;
        this.upkeep.begin();
        this.seeds?.request();
    }

    /**
     * `work` over the LIVE index — the idle pass may have rebound it since `load()`, so never the instance `ready()` cached —
     * once no graph upsert is part-way through; an upsert that starts meanwhile waits for it. Reads wait on the gate alone,
     * never on the `exclusive` chain: queries do not queue behind the idle pass, and a read issued inside another exclusive
     * section (the idle pass's embedder, `similar`) cannot wait on itself. The upsert's own section issues no read.
     */
    private async read<T>(work: (index: LoadedIndex) => Promise<T> | T): Promise<T> {
        await this.ready();
        // The engine may have been dropped (`dropEngine`) while this read waited: reload it (published only once whole).
        return this.gate.read(async () => {
            if (!this.index) await this.ready();
            return work(this.index!);
        });
    }

    /**
     * {@link read} for a pairs pass, once more when it fails: a write that stopped waiting for the pass (`readGate.ts`) changed
     * the index under it, and the second one runs after that write.
     */
    private readPairs(work: (index: LoadedIndex) => Promise<SimilarPair[]>): Promise<SimilarPair[]> {
        return this.read(work).catch((e: unknown) => {
            this.report(e);
            return this.read(work);
        });
    }

    /** Mutations and the idle pass run one at a time (the idle pass may swap the index). */
    private exclusive<T>(work: () => Promise<T>): Promise<T> {
        const mutate = async (): Promise<T> => {
            try {
                this.mutating = true;
                this.nearDup = undefined;
                // Through any load in progress (a section queued before a `dropEngine` starts on the WHOLE reloaded engine). In the try: a failed load clears `mutating`.
                await this.ready();
                return await work();
            } finally {
                this.mutating = false;
            }
        };
        const run = this.chain.then(mutate, mutate);
        this.chain = run.catch(() => undefined);
        return run;
    }

    /** The hits for `q`, without the claims a review is still comparing. A refused model file leaves the vector tier out: `tiers` is then what answered. */
    private async found(index: LoadedIndex, q: string, k: number): Promise<{ hits: IndexHit[]; tiers?: IndexTier[] }> {
        let tiers: IndexTier[] | undefined;
        const hits = await searchInSlices(index, q, k, createTimeBudget()).catch((e: unknown) => {
            if (!isFileRefusal(e)) throw e;
            tiers = index.tiers().filter((tier) => tier !== 'dense');
            return searchInSlices(index, q, k, createTimeBudget(), tiers);
        });
        return { hits: hits.filter((h) => !this.provisional.has(h.id)), ...(tiers ? { tiers } : {}) };
    }

    /** `write`, and once more without an embedder when the model file was refused during it (it left nothing behind). */
    private async unlessRefused<T>(write: () => Promise<T>): Promise<T> {
        try {
            return await write();
        } catch (e) {
            if (!isFileRefusal(e)) throw e;
            await this.upkeep.pass();
            return write();
        }
    }

    /** Inside the read gate. */
    private digestOf(index: LoadedIndex): Promise<string> {
        return digestInSlices(index, createTimeBudget()).catch((e: unknown) => {
            // A write that stopped waiting for this read (`readGate.ts`) changed the index between two slices.
            this.report(e);
            return index.digest();
        });
    }

    async search(q: string, k = 10): Promise<IndexHit[]> {
        return this.read(async (index) => {
            void this.upkeep.notice();
            return (await this.found(index, q, k)).hits;
        });
    }

    async recall(q: string, opts: { k?: number; hops?: 1 | 2 } = {}): Promise<Recall> {
        const k = opts.k ?? 8;
        return this.read(async (index) => {
            void this.upkeep.notice();
            const { hits, tiers = index.tiers() } = await this.found(index, q, k);
            return { hits: recalledHits(this.records, index, hits, opts.hops ?? 1, k * 2), tiers, digest: await this.digestOf(index) };
        });
    }

    /**
     * Near-duplicate pairs touching `ids`: between them and everything already in the index,
     * and among them. A claim a review has just written is not in the index yet (hosts index
     * the graph after the review), so `texts` carries the text of those: they are added to the
     * index under their own ids (the graph's next upsert replaces them) and the index is
     * compacted once, so the pairs come from the index's own embeddings and scoring. While the index waits for its vectors
     * under a changed embedder, the new claims cannot be compared: this does not wait for the rebuild, and answers without them.
     */
    async similar(ids: string[], texts: ReadonlyMap<string, string> = new Map()): Promise<SimilarPair[]> {
        await this.ready();
        const fresh: IndexDoc[] = ids.filter((id) => texts.has(id)).map((id) => ({ id, text: texts.get(id)! }));
        if (this.bound && this.index && lacksVectors(this.index)) {
            this.upkeep.schedule();
            return this.readPairs((index) => pairsTouching(index, ids, createTimeBudget()));
        }
        return this.unlessRefused(() => this.exclusive(async () => {
            // The idle pass may have swapped the index since `ready()`.
            const index = this.index!;
            // A claim an earlier run already indexed keeps its card (label + sections, entity keys): upsert replaces by id, and the raw claim text is the poorer card.
            const unseen = fresh.filter((d) => !index.has(d.id));
            if (unseen.length > 0) await this.gate.write(async () => {
                // Never a compaction that would embed the whole index here, behind the gate.
                const budget = createTimeBudget();
                const before = this.bound && !lacksVectors(index) ? await digestInSlices(index, budget) : undefined;
                await index.upsert(unseen);
                this.upkeep.noteUnembedded(index);
                for (const doc of unseen) this.provisional.add(doc.id);
                if (before !== undefined && await digestInSlices(index, budget) !== before) {
                    await compactInSlices(index, budget);
                    this.churn = 0;
                    this.upkeep.schedule();
                }
            });
            return pairsTouching(index, ids, createTimeBudget());
        }));
    }

    /**
     * Synchronous on purpose (the Duplication lens asks per render), so it does not pass the read gate: called between two
     * slices of an upsert it pairs a part-written index. Acceptable: the pass is a best-effort lens, never persisted or
     * digested, and such a result is not cached (`mutating`), so the next call after the upsert recomputes from the whole index.
     */
    nearDuplicates(): SimilarPair[] {
        const index = this.index;
        if (!index) {
            // A failed load reaches the next awaited call (which loads again); this best-effort lens only starts one.
            this.ready().catch(() => undefined);
            return [];
        }
        if (this.nearDup) return this.nearDup;
        const pairs = index.similarPairs(NEAR_DUPLICATES);
        // A synchronous query during an asynchronous upsert sees the current rows, but may not cache an intermediate state.
        if (!this.mutating) this.nearDup = pairs;
        return pairs;
    }

    /**
     * Passes the read gate, so searches go on and a write waits for it. Callers at once share one pass. As best-effort as the
     * synchronous form: it does not wait for a load, and never rejects. Undefined when the pass failed twice.
     */
    async nearDuplicatesCooperative(): Promise<SimilarPair[] | undefined> {
        if (!this.index) return this.nearDuplicates();
        return this.pairing ??= this.readPairs(async (index) => {
            const pairs = this.nearDup ?? await similarPairsInSlices(index, NEAR_DUPLICATES, createTimeBudget());
            // Not those of an engine that a write replaced without waiting for this pass.
            if (!this.mutating && this.index === index) this.nearDup = pairs;
            return pairs;
        }).catch((e: unknown): undefined => {
            this.report(e);
        }).finally(() => { this.pairing = undefined; });
    }

    /** The review's graph upsert: the only one that settles provisional cards (the graph is the truth about what was written). */
    upsertFromGraph(g: KnowledgeGraph): Promise<void> {
        return this.upsert(g, undefined, true);
    }

    /** A seed's upsert (the code pack's cards): leaves a running review's provisional cards alone. */
    upsertGraph(g: KnowledgeGraph, extraKeys?: ReadonlyMap<string, readonly string[]>): Promise<void> {
        return this.upsert(g, extraKeys, false);
    }

    /** A refresh's chunks and removals as one revision (`hostIndexCommit.ts`): all land, or the index stays as it was and this rejects. */
    async commitGraphs(batch: readonly StagedGraph[], removeIds: readonly string[] = []): Promise<void> {
        if (batch.length === 0 && removeIds.length === 0) return;
        await this.commit(batch, removeIds, undefined, false);
    }

    private readonly commitTarget: CommitTarget = {
        engine: () => this.index!, records: this.records, discard: () => this.dropEngine(), changed: (cards) => this.upkeep.wrote(cards, []),
    };

    /**
     * A commit failed and so did its rollback (`hostIndexCommit.ts`), or the idle pass retires a stand-in once its file reads
     * again: the engine is dropped with every record and the provisional claims, never persisted; the next use loads the file
     * again (a fresh index, re-seeded — never saved over it if that read fails: `hostIndexStore.ts`).
     */
    private dropEngine(): void {
        this.index = undefined;
        this.bound = undefined;
        this.unembedded = false;
        this.churn = 0;
        this.loading = undefined;
        this.store.forget();
        this.upkeep.dropped();
        this.nearDup = undefined;
        clearRecords(this.records);
        this.provisional.clear();
    }

    /**
     * Inside the exclusive section, before a write nothing re-derives (a review's graph or retire): on a stand-in for a file
     * that could not be read (`hostIndexStore.ts`) acknowledging it would lose it when the stand-in is retired. If the file
     * reads now, the stand-in is retired here (behind the gate) and reloaded, so the write lands on the last good revision
     * and is persisted; otherwise it is refused (`IndexUnreadableError`) with nothing written. A successor (or an
     * in-memory host) passes at once.
     */
    private async persistable(): Promise<void> {
        if (this.store.persistable) return;
        if (!(await this.store.readableAgain())) this.store.refuse();
        await this.gate.write(async () => this.dropEngine());
        await this.ready();
        // The reload's own read failed again: still a stand-in.
        if (!this.store.persistable) this.store.refuse();
    }

    private async upsert(g: KnowledgeGraph, extraKeys: ReadonlyMap<string, readonly string[]> | undefined, settleProvisional: boolean): Promise<void> {
        await this.ready();
        if (settleProvisional) await this.o.waitForSeed?.()?.catch(() => undefined);
        // A review's graph is the one upsert nothing re-derives: it must land where it can be persisted.
        await this.commit([{ graph: g, ...(extraKeys ? { extraKeys } : {}) }], [], settleProvisional ? new Set(g.nodes.map((n) => n.ref)) : undefined, settleProvisional);
    }

    /**
     * The ONE write path (`hostIndexCommit.ts`): the cards are staged in the exclusive section but outside the read gate (reads
     * go on), then committed behind it, all or nothing. `settle` keeps these provisional claim cards and settles the rest
     * (a review's graph: the claims it does not hold were never written; a discarded review: none kept): they are removed in
     * the same commit, and the provisional set is cleared only once it lands. `kept`: nothing re-derives this write
     * ({@link persistable}).
     */
    private async commit(batch: readonly StagedGraph[], removeIds: readonly string[], settle: ReadonlySet<string> | undefined, kept: boolean): Promise<void> {
        await this.unlessRefused(() => this.exclusive(async () => {
            if (kept) await this.persistable();
            const staged = await stageCards(batch, this.pacing);
            await this.gate.write(async () => {
                const phantoms = settle ? [...this.provisional].filter((id) => !settle.has(id)) : [];
                const changed = await commitCards(this.commitTarget, staged, [...removeIds, ...phantoms], this.pacing);
                this.churn += changed;
                this.upkeep.wrote([], removeIds);
                if (changed > 0) this.upkeep.noteUnembedded(this.index!);
                if (settle) this.provisional.clear();
            });
        }));
        this.upkeep.schedule();
    }

    async discardProvisional(): Promise<void> {
        if (this.provisional.size === 0) return;
        await this.commit([], [], new Set(), false);
    }

    remove(ids: string[]): void {
        void this.exclusive(() => this.removeNow(ids))
            .then(() => this.upkeep.schedule(), this.report);
    }

    /** Inside the exclusive section, behind the gate: drops the cards and every record of them. */
    private removeNow(ids: Iterable<string>): Promise<void> {
        const list = [...ids];
        return this.gate.write(async () => {
            this.index!.remove(list);
            forgetRecords(this.records, list);
            this.churn += list.length;
            this.upkeep.wrote([], list);
        });
    }

    removeSources(fileRefs: readonly string[]): void {
        if (fileRefs.length === 0) return;
        void this.exclusive(async () => {
            // A review's retire: nothing re-derives it either.
            await this.persistable();
            await this.removeNow(cardsOfFiles(this.index!, fileRefs));
        }).then(() => this.upkeep.schedule(), this.report);
    }

    async digest(): Promise<string> {
        return this.read((index) => this.digestOf(index));
    }

    async size(): Promise<number> {
        return this.read((index) => index.size());
    }

    async flush(): Promise<void> {
        await (await this.upkeep.pass()).done;
    }
}

/** One root's index over the host's ports. The host keeps one per root id. */
export function createHostKnowledgeIndex(options: HostIndexOptions): HostKnowledgeIndexCore {
    return new HostIndex(options);
}
