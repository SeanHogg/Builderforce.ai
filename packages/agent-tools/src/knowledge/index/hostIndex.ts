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
 *   - IDLE: a changed embedder fingerprint (a warm model appeared, or another one) ⇒
 *     rebind, and `compact()` re-embeds every card — the engine never mixes fingerprints;
 *     churn over 10% since the last compaction ⇒ `compact()`; then persist when the digest
 *     moved (atomic) — and only over a file the live engine succeeds (`hostIndexStore.ts`: never from a stand-in for a file
 *     that could not be read). Queries wait only for the rebind + compaction (behind the read gate), never for the idle schedule or the write;
 *   - a write nothing re-derives (a review's graph, a review's retire) is acknowledged only where it can be persisted: on a
 *     stand-in for an unreadable file it first retires the stand-in if the file reads now, else it is refused
 *     ({@link HostIndex.persistable}) — the seed's own writes are re-derived by every load, so the stand-in still takes them.
 */

import {
    createKnowledgeIndex, fileRefOf, loadKnowledgeIndex, pathOfRef,
    type EmbedderPort, type GraphNeighbours, type IndexDoc, type IndexHit, type IndexParams, type KnowledgeGraph, type NodeRef, type SimilarPair,
} from '@seanhogg/builderforce-memory/knowledge';
import type { HitMeta, HostKnowledgeIndexCore, IdleScheduler, KnowledgeIndexFiles, Recall, RecalledHit, StagedGraph } from './contract.js';
import { upsertBudget } from './cooperativeUpsert.js';
import { commitCards, stageCards, type CommitTarget } from './hostIndexCommit.js';
import { clearRecords, forgetRecords, graphNeighbours, recordStoredSignatures, type Edge, type GraphRecords } from './hostIndexGraph.js';
import { PersistedIndexStore } from './hostIndexStore.js';
import type { LoadedIndex } from './persistence.js';
import { ReadGate, type ReadGateOptions } from './readGate.js';
import { SeedRunner } from './seedRunner.js';

export { META_TEXT_EXCERPT } from './hostIndexGraph.js';

/** Churn share since the last compaction that triggers the next one. */
export const COMPACT_CHURN = 0.1;
/** The Duplication lens's default near-duplicate floor (design: "Consumers"). */
export const NEAR_DUPLICATE_MIN = 0.92;
/** Most pairs one similar-pairs pass returns. */
export const NEAR_DUPLICATE_MAX_PAIRS = 2_000;
/** Most pairs `similar` keeps for any one claim it was asked about (best first). */
export const SIMILAR_PAIRS_PER_ID = 20;

export interface HostIndexOptions {
    rootId: string;
    /** The index file; absent (or no `files`) ⇒ in memory only. */
    path?: string;
    files?: KnowledgeIndexFiles;
    /** The warm embedder right now (`resolveWarmEmbedder`); undefined ⇒ exact + lexical only. */
    embedder?: () => Promise<EmbedderPort | undefined>;
    idle: IdleScheduler;
    /** Fills the root on first use (the workspace repository: the code pack). Runs in the background. */
    seed?: (index: HostKnowledgeIndexCore) => Promise<void>;
    /** A review must publish after the workspace seed it supersedes. Reads can use the current index throughout. */
    waitForSeed?: () => Promise<void> | undefined;
    params?: Partial<IndexParams>;
    onError?: (e: unknown) => void;
    /**
     * The yield of a graph upsert's card build and slices (asked after every card), and of the load-time signature recording
     * of a stored index (asked after every stored card, `recordStoredSignatures`). Default: a fresh time budget per upsert and
     * per load (`upsertBudget`). Tests inject one.
     */
    pause?: () => Promise<void>;
    /** How long a write waits for running reads, and its timer (`readGate.ts`). Tests inject them. */
    readDrain?: Pick<ReadGateOptions, 'drainTimeoutMs' | 'timer'>;
}

const prefixOf = (id: string): string => id.slice(0, id.indexOf(':') + 1);
/** The file ref of an index card id: every card is stored under its node ref, so the string the engine lists is one. */
const fileOfCardId = (id: string): string => fileRefOf(id as NodeRef);

class HostIndex implements HostKnowledgeIndexCore {
    private index: LoadedIndex | undefined;
    /** The fingerprint of the embedder the live index is bound to (undefined: none). */
    private bound: string | undefined;
    private loading: Promise<void> | undefined;
    /** The file and whether the engine may be saved over it (`hostIndexStore.ts`); the seed, never two at once (`seedRunner.ts`). */
    private readonly store: PersistedIndexStore;
    private readonly seeds: SeedRunner | undefined;
    private churn = 0;
    private chain: Promise<unknown> = Promise.resolve();
    private readonly hashes = new Map<string, string>();
    private readonly meta = new Map<string, HitMeta>();
    private readonly adjacency = new Map<string, Edge[]>();
    /** The three maps above, as `hostIndexGraph.ts` writes them. */
    private readonly records: GraphRecords = { hashes: this.hashes, meta: this.meta, adjacency: this.adjacency };
    private nearDup: SimilarPair[] | undefined;
    private mutating = false;
    /** Every engine mutation (upsert slices, removes, `similar`'s cards, the idle pass's rebind + compaction) runs behind this, after running reads drain ({@link read}). */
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
        this.store = new PersistedIndexStore(o.files, o.path, (e) => o.onError?.(e));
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
        this.index = index;
        this.bound = embedder?.fingerprint;
        if (embedder && index.size() > 0 && !index.tiers().includes('dense')) this.scheduleIdle();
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
        this.o.idle(() => this.flush());
    }

    /** A query noticed the warm embedder differs from the bound one: re-embed on idle. */
    private async noticeEmbedder(): Promise<void> {
        if (!this.o.embedder) return;
        const now = await this.warmEmbedder();
        if (now?.fingerprint !== this.bound && (now || this.bound)) this.scheduleIdle();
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
            const hits = (await index.search(q, { k })).filter((h) => !this.provisional.has(h.id));
            const own = new Set(hits.map((h) => h.id));
            const expanded = index.expand(hits, this.neighbours, { hops: opts.hops ?? 1 }).slice(0, k * 2);
            const out: RecalledHit[] = expanded.map((h) => {
                const path = pathOfRef(h.id);
                const meta = this.meta.get(h.id);
                return { ...h, ...(path ? { path } : {}), ...(meta ? { meta } : {}), ...(own.has(h.id) ? {} : { expanded: true }) };
            });
            return { hits: out, tiers: index.tiers(), digest: index.digest() };
        });
    }

    private readonly neighbours: GraphNeighbours = graphNeighbours(this.records);

    /**
     * Near-duplicate pairs touching `ids`: between them and everything already in the index,
     * and among them. A claim a review has just written is not in the index yet (hosts index
     * the graph after the review), so `texts` carries the text of those: they are added to the
     * index under their own ids (the graph's next upsert replaces them) and the index is
     * compacted once, so the pairs come from the index's own embeddings and scoring.
     */
    async similar(ids: string[], texts: ReadonlyMap<string, string> = new Map()): Promise<SimilarPair[]> {
        await this.ready();
        const wanted = new Set(ids);
        const fresh: IndexDoc[] = ids.filter((id) => texts.has(id)).map((id) => ({ id, text: texts.get(id)! }));
        const out: SimilarPair[] = [];
        await this.exclusive(async () => {
            // The idle pass may have swapped the index since `ready()`.
            const index = this.index!;
            // A claim an earlier run already indexed keeps its card (label + sections, entity keys): upsert replaces by id, and the raw claim text is the poorer card.
            const unseen = fresh.filter((d) => !index.has(d.id));
            if (unseen.length > 0) await this.gate.write(async () => {
                const before = this.bound ? index.digest() : undefined;
                await index.upsert(unseen);
                for (const doc of unseen) this.provisional.add(doc.id);
                if (before !== undefined && index.digest() !== before) {
                    await index.compact();
                    this.churn = 0;
                    this.scheduleIdle();
                }
            });
            // The index caps a pass at its best pairs overall, which could be none of ours: take
            // them all, keep the ones that touch the ids asked about, and cap per asked id.
            const perId = new Map<string, number>();
            for (const idPrefix of [...new Set(ids.map(prefixOf))].sort()) {
                for (const p of index.similarPairs({ minSimilarity: NEAR_DUPLICATE_MIN, maxPairs: Number.MAX_SAFE_INTEGER, ...(idPrefix ? { idPrefix } : {}) })) {
                    const mine = [p.a, p.b].filter((id) => wanted.has(id));
                    if (mine.length === 0 || mine.every((id) => (perId.get(id) ?? 0) >= SIMILAR_PAIRS_PER_ID)) continue;
                    for (const id of mine) perId.set(id, (perId.get(id) ?? 0) + 1);
                    out.push(p);
                }
            }
        });
        return out.sort((x, y) => (x.a < y.a ? -1 : x.a > y.a ? 1 : x.b < y.b ? -1 : x.b > y.b ? 1 : 0));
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
                this.churn += await commitCards(this.commitTarget, staged, [...removeIds, ...phantoms], this.o.pause);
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
        const gone = new Set(fileRefs);
        void this.exclusive(async () => {
            // A review's retire: nothing re-derives it either.
            await this.persistable();
            // The engine's own ids by prefix (ids only): the section cards of EVERY session go with their file's, not just the ones
            // this session upserted. A prefix also matches a sibling path (`a.ts` / `a.tsx`): `fileRefOf` keeps only the retired files'.
            // The live engine is always the shipped one (`LoadedIndex`), which always lists its ids: no fallback.
            const index = this.index!;
            const ids = new Set(fileRefs);
            for (const ref of gone) for (const id of index.ids(ref)) if (gone.has(fileOfCardId(id))) ids.add(id);
            await this.removeNow(ids);
        }).then(() => this.scheduleIdle(), (e: unknown) => this.o.onError?.(e));
    }

    async digest(): Promise<string> {
        return this.read((index) => index.digest());
    }

    async size(): Promise<number> {
        return this.read((index) => index.size());
    }

    async flush(): Promise<void> {
        await this.exclusive(() => this.idlePass());
    }

    private async idlePass(): Promise<void> {
        // Fetched before the gate: the embedder port may itself read the index (the read rule, `readGate.ts`).
        const embedder = await this.warmEmbedder();
        await this.gate.write(async () => {
            let index = this.index!;
            if (embedder?.fingerprint !== this.bound) {
                // Rebind: the stored state under the embedder warm now. A different
                // fingerprint leaves the dense tier absent until the compaction below.
                index = this.index = loadKnowledgeIndex(index.serialize(), embedder);
                this.bound = embedder?.fingerprint;
            }
            const size = index.size();
            const mismatch = !!embedder && size > 0 && !index.tiers().includes('dense');
            if (embedder && size > 0 && (mismatch || this.churn > size * COMPACT_CHURN)) {
                await index.compact();
                this.churn = 0;
            }
        });
        // Claims a review is still comparing are not knowledge yet: nothing is saved until they are written or dropped.
        if (this.provisional.size > 0) return;
        // A stand-in for a file that could not be read is never saved over it; once the file reads, the next use loads it.
        if (await this.store.readableAgain()) return this.dropEngine();
        await this.store.save(this.index!);
    }
}

/** One root's index over the host's ports. The host keeps one per root id. */
export function createHostKnowledgeIndex(options: HostIndexOptions): HostKnowledgeIndexCore {
    return new HostIndex(options);
}
