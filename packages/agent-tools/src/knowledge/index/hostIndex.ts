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
 *   - IDLE: a changed embedder fingerprint (a warm model appeared, or another one) ⇒ rebind; where the stored vectors are not
 *     that embedder's, every card is embedded again BESIDE the live index (`embedderRebuild.ts`), which goes on answering from
 *     its exact and lexical tiers and taking writes — the engine never mixes fingerprints;
 *     churn over 10% since the last compaction ⇒ `compact()` (it embeds nothing: a written card has its vector already);
 *     then persist when the digest moved (atomic) — and only over a file the live engine succeeds (`hostIndexStore.ts`: never
 *     from a stand-in for a file that could not be read). Queries wait only for a swap or that compaction (behind the read
 *     gate), never for an embedding of the whole index, the idle schedule or the write;
 *   - a write nothing re-derives (a review's graph, a review's retire) is acknowledged only where it can be persisted: on a
 *     stand-in for an unreadable file it first retires the stand-in if the file reads now, else it is refused
 *     ({@link HostIndex.persistable}) — the seed's own writes are re-derived by every load, so the stand-in still takes them.
 */

import {
    createKnowledgeIndex, loadKnowledgeIndex,
    type EmbedderPort, type IndexDoc, type IndexHit, type KnowledgeGraph, type SimilarPair,
} from '@seanhogg/builderforce-memory/knowledge';
import type { HostKnowledgeIndexCore, Recall, StagedGraph } from './contract.js';
import { upsertBudget } from './cooperativeUpsert.js';
import { commitCards, stageCards, type CommitTarget } from './hostIndexCommit.js';
import { EmbedderRebuild, lacksVectors } from './embedderRebuild.js';
import { cardsOfFiles, clearRecords, forgetRecords, recalledHits, recordStoredSignatures, type GraphRecords } from './hostIndexGraph.js';
import type { HostIndexOptions } from './hostIndexOptions.js';
import { NEAR_DUPLICATE_MAX_PAIRS, NEAR_DUPLICATE_MIN, pairsTouching } from './hostIndexPairs.js';
import { PersistedIndexStore } from './hostIndexStore.js';
import type { LoadedIndex } from './persistence.js';
import { ReadGate } from './readGate.js';
import { SeedRunner } from './seedRunner.js';

export type { HostIndexOptions } from './hostIndexOptions.js';
export { META_TEXT_EXCERPT } from './hostIndexGraph.js';
export { NEAR_DUPLICATE_MAX_PAIRS, NEAR_DUPLICATE_MIN, SIMILAR_PAIRS_PER_ID } from './hostIndexPairs.js';

/** Churn share since the last compaction that triggers the next one. */
export const COMPACT_CHURN = 0.1;

class HostIndex implements HostKnowledgeIndexCore {
    private index: LoadedIndex | undefined;
    /** The fingerprint of the embedder the live index is bound to (undefined: none). */
    private bound: string | undefined;
    private loading: Promise<void> | undefined;
    /** The file and whether the engine may be saved over it (`hostIndexStore.ts`); the seed, never two at once (`seedRunner.ts`). */
    private readonly store: PersistedIndexStore;
    private readonly seeds: SeedRunner | undefined;
    private readonly rebuild: EmbedderRebuild;
    /** The live index keeps stored vectors, and holds cards written while they could not be extended: those have none yet. */
    private unembedded = false;
    private churn = 0;
    private chain: Promise<unknown> = Promise.resolve();
    private readonly hashes: GraphRecords['hashes'] = new Map();
    private readonly meta: GraphRecords['meta'] = new Map();
    private readonly adjacency: GraphRecords['adjacency'] = new Map();
    private readonly records: GraphRecords = { hashes: this.hashes, meta: this.meta, adjacency: this.adjacency };
    private nearDup: SimilarPair[] | undefined;
    private mutating = false;
    /** Every engine mutation (upsert slices, removes, `similar`'s cards, the idle pass's compaction) and every swap of the engine runs behind this, after running reads drain ({@link read}). */
    private readonly gate: ReadGate;
    /**
     * Cards `similar` added for a review's new claims before the graph (and so a node) backs
     * them. They answer no search and are never persisted; the next graph upsert (or
     * {@link discardProvisional}) drops the ones it does not hold — so a review that stopped
     * before writing leaves nothing behind. Only cards `similar` ADDED are tracked here: a
     * claim an earlier run already indexed is an ordinary card.
     */
    private readonly provisional = new Set<string>();

    constructor(private readonly o: HostIndexOptions) {
        this.gate = new ReadGate({ ...o.readDrain, onDrainTimeout: (e) => o.onError?.(e) });
        this.store = new PersistedIndexStore(o.files, o.path, (e) => o.onError?.(e), o.olderPaths);
        this.rebuild = new EmbedderRebuild({
            rootId: o.rootId, onError: (e) => o.onError?.(e),
            ...(o.files ? { files: o.files } : {}), ...(o.path ? { path: o.path } : {}), ...(o.notice ? { notice: o.notice } : {}),
            host: {
                live: () => this.index!,
                bound: () => this.bound,
                unembedded: () => this.unembedded,
                exclusive: (work) => this.exclusive(work),
                swap: async (next) => {
                    await this.gate.write(async () => { this.index = next; });
                    this.churn = 0;
                    this.unembedded = false;
                },
                persist: () => this.persist(),
            },
        });
        const seed = o.seed;
        this.seeds = seed ? new SeedRunner(() => seed(this), (e) => o.onError?.(e)) : undefined;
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
        const embedder = await this.warmEmbedder();
        clearRecords(this.records);
        const stored = await this.store.load(embedder);
        const index = stored ?? createKnowledgeIndex({ ...(embedder ? { embedder } : {}), ...(this.o.params ? { params: this.o.params } : {}) });
        // What the stored index holds, so churn after the load counts only real changes (`hostIndexCommit.ts`). Cooperatively.
        if (stored) await recordStoredSignatures(this.records, stored, upsertBudget(this.o.pause));
        this.unembedded = !!stored && index.storage().nodes > 0 && await this.store.hasUnembedded();
        this.index = index;
        this.bound = embedder?.fingerprint;
        // An index an earlier generation's file held is saved under this one's name as soon as it is quiet.
        if ((embedder && (this.unembedded || lacksVectors(index))) || this.store.imported) this.scheduleIdle();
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

    private async warmEmbedder(): Promise<EmbedderPort | undefined> {
        return this.o.embedder ? this.o.embedder().catch(() => undefined) : undefined;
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

    private scheduleIdle(): void {
        this.o.idle(async () => {
            const rebuilt = await this.pass();
            if (!this.o.detachRebuild) await rebuilt.done;
        });
    }

    /** Cards were just written to `index`: without its vector tier they got no vector, which matters where it keeps stored ones. */
    private noteUnembedded(index: LoadedIndex): void {
        if (lacksVectors(index) && index.storage().nodes > 0) this.unembedded = true;
    }

    /** A query noticed the warm embedder differs from the bound one (or a rebuild failed a while ago): re-embed on idle. */
    private async noticeEmbedder(): Promise<void> {
        if (!this.o.embedder) return;
        const now = await this.warmEmbedder();
        if (now?.fingerprint !== this.bound || (now && this.rebuild.retryDue())) this.scheduleIdle();
    }

    async search(q: string, k = 10): Promise<IndexHit[]> {
        return this.read(async (index) => {
            void this.noticeEmbedder();
            return (await index.search(q, { k })).filter((h) => !this.provisional.has(h.id));
        });
    }

    async recall(q: string, opts: { k?: number; hops?: 1 | 2 } = {}): Promise<Recall> {
        const k = opts.k ?? 8;
        return this.read(async (index) => {
            void this.noticeEmbedder();
            const found = (await index.search(q, { k })).filter((h) => !this.provisional.has(h.id));
            return { hits: recalledHits(this.records, index, found, opts.hops ?? 1, k * 2), tiers: index.tiers(), digest: index.digest() };
        });
    }

    /**
     * Near-duplicate pairs touching `ids`: between them and everything already in the index,
     * and among them. A claim a review has just written is not in the index yet (hosts index
     * the graph after the review), so `texts` carries the text of those: they are added to the
     * index under their own ids (the graph's next upsert replaces them) and the index is
     * compacted once, so the pairs come from the index's own embeddings and scoring. While the index waits for its vectors
     * under a changed embedder, this waits for that rebuild (searches do not); where it failed, there is nothing to pair with.
     */
    async similar(ids: string[], texts: ReadonlyMap<string, string> = new Map()): Promise<SimilarPair[]> {
        await this.ready();
        const fresh: IndexDoc[] = ids.filter((id) => texts.has(id)).map((id) => ({ id, text: texts.get(id)! }));
        if (fresh.length > 0 && this.bound && this.index && lacksVectors(this.index)) await this.flush().catch((e: unknown) => this.o.onError?.(e));
        return this.exclusive(async () => {
            // The idle pass may have swapped the index since `ready()`.
            const index = this.index!;
            // A claim an earlier run already indexed keeps its card (label + sections, entity keys): upsert replaces by id, and the raw claim text is the poorer card.
            const unseen = fresh.filter((d) => !index.has(d.id));
            if (unseen.length > 0) await this.gate.write(async () => {
                // Never a compaction that would embed the whole index here, behind the gate.
                const before = this.bound && !lacksVectors(index) ? index.digest() : undefined;
                await index.upsert(unseen);
                this.noteUnembedded(index);
                for (const doc of unseen) this.provisional.add(doc.id);
                if (before !== undefined && index.digest() !== before) {
                    await index.compact();
                    this.churn = 0;
                    this.scheduleIdle();
                }
            });
            return pairsTouching(index, ids);
        });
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
        const pairs = index.similarPairs({ minSimilarity: NEAR_DUPLICATE_MIN, maxPairs: NEAR_DUPLICATE_MAX_PAIRS, idPrefix: 'src:' });
        // A synchronous query during an asynchronous upsert sees the current rows, but may not cache an intermediate state.
        if (!this.mutating) this.nearDup = pairs;
        return pairs;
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

    private readonly commitTarget: CommitTarget = { engine: () => this.index!, records: this.records, discard: () => this.dropEngine() };

    /**
     * A commit failed and so did its rollback (`hostIndexCommit.ts`), or the idle pass retires a stand-in once its file reads
     * again: the engine is dropped with every record and the provisional claims, never persisted; the next use loads the file
     * again (a fresh index, re-seeded — never saved over it if that read fails: `hostIndexStore.ts`).
     */
    private dropEngine(): void {
        this.index = undefined;
        this.loading = undefined;
        this.bound = undefined;
        this.store.forget();
        this.unembedded = false;
        this.churn = 0;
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
        await this.exclusive(async () => {
            if (kept) await this.persistable();
            const staged = await stageCards(batch, this.o.pause);
            await this.gate.write(async () => {
                const phantoms = settle ? [...this.provisional].filter((id) => !settle.has(id)) : [];
                const changed = await commitCards(this.commitTarget, staged, [...removeIds, ...phantoms], this.o.pause);
                this.churn += changed;
                if (changed > 0) this.noteUnembedded(this.index!);
                if (settle) this.provisional.clear();
            });
        });
        this.scheduleIdle();
    }

    async discardProvisional(): Promise<void> {
        if (this.provisional.size === 0) return;
        await this.commit([], [], new Set(), false);
    }

    remove(ids: string[]): void {
        void this.exclusive(() => this.removeNow(ids))
            .then(() => this.scheduleIdle(), (e: unknown) => this.o.onError?.(e));
    }

    /** Inside the exclusive section, behind the gate: drops the cards and every record of them. */
    private removeNow(ids: Iterable<string>): Promise<void> {
        const list = [...ids];
        return this.gate.write(async () => {
            this.index!.remove(list);
            forgetRecords(this.records, list);
            this.churn += list.length;
        });
    }

    removeSources(fileRefs: readonly string[]): void {
        if (fileRefs.length === 0) return;
        void this.exclusive(async () => {
            // A review's retire: nothing re-derives it either.
            await this.persistable();
            await this.removeNow(cardsOfFiles(this.index!, fileRefs));
        }).then(() => this.scheduleIdle(), (e: unknown) => this.o.onError?.(e));
    }

    async digest(): Promise<string> {
        return this.read((index) => index.digest());
    }

    async size(): Promise<number> {
        return this.read((index) => index.size());
    }

    async flush(): Promise<void> {
        await (await this.pass()).done;
    }

    /** One idle pass. `done` settles with the rebuild it started or joined, if any (wrapped: an async function would wait for a bare promise). */
    private async pass(): Promise<{ done: Promise<void> }> {
        const embedder = await this.exclusive(() => this.idlePass());
        return { done: embedder ? this.rebuild.run(embedder) : Promise.resolve() };
    }

    /** Rebinds, compacts on churn and saves. Returns the embedder the index's cards still need vectors of, if any. */
    private async idlePass(): Promise<EmbedderPort | undefined> {
        // Fetched before the gate: the embedder port may itself read the index (the read rule, `readGate.ts`).
        const embedder = await this.warmEmbedder();
        if (embedder?.fingerprint !== this.bound) {
            // Rebind: the stored state under the embedder warm now. A different fingerprint leaves the dense tier absent until
            // the rebuild lands. Loaded before the gate: no write can come in between (the exclusive section).
            const rebound = loadKnowledgeIndex(this.index!.serialize(), embedder);
            await this.gate.write(async () => {
                this.index = rebound;
                this.bound = embedder?.fingerprint;
            });
        }
        const index = this.index!;
        const needed = !!embedder && (this.unembedded || lacksVectors(index));
        if (embedder && !needed && this.churn > index.size() * COMPACT_CHURN) {
            await this.gate.write(() => index.compact());
            this.churn = 0;
        }
        const saved = await this.persist();
        if (saved && embedder && !needed && index.size() > 0) await this.rebuild.settled();
        return needed && this.index ? embedder : undefined;
    }

    /** Inside the exclusive section: saves the live index where it may be. Whether the file holds it now. */
    private async persist(): Promise<boolean> {
        // Claims a review is still comparing are not knowledge yet: nothing is saved until they are written or dropped.
        if (this.provisional.size > 0) return false;
        // A stand-in for a file that could not be read is never saved over it; once the file reads, the next use loads it.
        if (await this.store.readableAgain()) {
            this.dropEngine();
            return false;
        }
        return this.store.save(this.index!, this.unembedded);
    }
}

/** One root's index over the host's ports. The host keeps one per root id. */
export function createHostKnowledgeIndex(options: HostIndexOptions): HostKnowledgeIndexCore {
    return new HostIndex(options);
}
