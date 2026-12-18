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
 *     moved (atomic). Queries wait only for the rebind + compaction (behind the read gate), never for the idle schedule or the write.
 */

import {
    createKnowledgeIndex, fileRefOf, loadKnowledgeIndex, pathOfRef,
    type EmbedderPort, type GraphNeighbours, type IndexDoc, type IndexHit, type IndexParams, type KnowledgeGraph, type NodeRef, type SimilarPair,
} from '@seanhogg/builderforce-memory/knowledge';
import type { HitMeta, HostKnowledgeIndexCore, IdleScheduler, KnowledgeIndexFiles, Recall, RecalledHit, StagedGraph } from './contract.js';
import { upsertBudget } from './cooperativeUpsert.js';
import { commitCards, stageCards, type CommitTarget } from './hostIndexCommit.js';
import { forgetRecords, graphNeighbours, recordStoredSignatures, type Edge, type GraphRecords } from './hostIndexGraph.js';
import { readStoredIndex, writeIndexAtomic, type LoadedIndex } from './persistence.js';
import { ReadGate, type ReadGateOptions } from './readGate.js';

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
    private persisted: string | undefined;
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
    }

    get rootId(): string {
        return this.o.rootId;
    }

    /** Loaded. Resolves to nothing on purpose: the idle pass may rebind `this.index`, so callers read the live one after it. */
    private ready(): Promise<void> {
        return (this.loading ??= this.load());
    }

    private async load(): Promise<void> {
        const embedder = await this.warmEmbedder();
        const stored = this.o.path && this.o.files ? await readStoredIndex(this.o.files, this.o.path, embedder) : undefined;
        const index = stored ?? createKnowledgeIndex({ ...(embedder ? { embedder } : {}), ...(this.o.params ? { params: this.o.params } : {}) });
        this.index = index;
        this.bound = embedder?.fingerprint;
        if (stored) {
            this.persisted = index.digest();
            // What the stored index holds, so churn after the load counts only real changes (`hostIndexCommit.ts`). Cooperatively.
            await recordStoredSignatures(this.records, index, upsertBudget(this.o.pause));
        }
        if (embedder && index.size() > 0 && !index.tiers().includes('dense')) this.scheduleIdle();
        if (this.o.seed) void this.o.seed(this).catch((e: unknown) => this.o.onError?.(e));
    }

    /**
     * `work` over the LIVE index — the idle pass may have rebound it since `load()`, so never the instance `ready()` cached —
     * once no graph upsert is part-way through; an upsert that starts meanwhile waits for it. Reads wait on the gate alone,
     * never on the `exclusive` chain: queries do not queue behind the idle pass, and a read issued inside another exclusive
     * section (the idle pass's embedder, `similar`) cannot wait on itself. The upsert's own section issues no read.
     */
    private async read<T>(work: (index: LoadedIndex) => Promise<T> | T): Promise<T> {
        await this.ready();
        // The engine may have been dropped (a commit whose rollback failed: `dropEngine`) while this read waited: reload it.
        return this.gate.read(async () => work(this.index ?? (await this.reloaded())));
    }

    private async warmEmbedder(): Promise<EmbedderPort | undefined> {
        return this.o.embedder ? this.o.embedder().catch(() => undefined) : undefined;
    }

    /** Mutations and the idle pass run one at a time (the idle pass may swap the index). */
    private exclusive<T>(work: () => Promise<T>): Promise<T> {
        const mutate = async (): Promise<T> => {
            this.mutating = true;
            this.nearDup = undefined;
            // A section queued before the engine was dropped (`dropEngine`) starts on the reloaded one.
            if (!this.index) await this.ready();
            try { return await work(); }
            finally { this.mutating = false; }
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
            void this.ready();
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
        await this.ready();
        await this.commit(batch, removeIds, undefined);
    }

    private readonly commitTarget: CommitTarget = { engine: () => this.index!, records: this.records, discard: () => this.dropEngine() };

    /**
     * A commit failed and so did its rollback (`hostIndexCommit.ts`): the live engine holds a half revision. It is dropped with
     * every record of it and never persisted; the next use loads the last persisted revision again (in memory only: a fresh
     * index, re-seeded). The provisional claims go with it.
     */
    private dropEngine(): void {
        this.index = undefined;
        this.loading = undefined;
        this.bound = undefined;
        this.persisted = undefined;
        this.churn = 0;
        this.nearDup = undefined;
        this.hashes.clear();
        this.meta.clear();
        this.adjacency.clear();
        this.provisional.clear();
    }

    /** The live engine, loaded again if it was dropped. */
    private async reloaded(): Promise<LoadedIndex> {
        await this.ready();
        return this.index!;
    }

    private async upsert(g: KnowledgeGraph, extraKeys: ReadonlyMap<string, readonly string[]> | undefined, settleProvisional: boolean): Promise<void> {
        await this.ready();
        if (settleProvisional) await this.o.waitForSeed?.()?.catch(() => undefined);
        await this.commit([{ graph: g, ...(extraKeys ? { extraKeys } : {}) }], [], settleProvisional ? new Set(g.nodes.map((n) => n.ref)) : undefined);
    }

    /**
     * The ONE write path (`hostIndexCommit.ts`): the cards are staged in the exclusive section but outside the read gate (reads
     * go on), then committed behind it, all or nothing. `settle` keeps these provisional claim cards and settles the rest
     * (a review's graph: the claims it does not hold were never written; a discarded review: none kept): they are removed in
     * the same commit, and the provisional set is cleared only once it lands.
     */
    private async commit(batch: readonly StagedGraph[], removeIds: readonly string[], settle: ReadonlySet<string> | undefined): Promise<void> {
        await this.exclusive(async () => {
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
        await this.ready();
        await this.commit([], [], new Set());
    }

    remove(ids: string[]): void {
        void this.ready().then(() => this.exclusive(() => this.removeNow(ids)))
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
        void this.ready().then(() => this.exclusive(async () => {
            // The engine's own ids by prefix (ids only): the section cards of EVERY session go with their file's, not just the ones
            // this session upserted. A prefix also matches a sibling path (`a.ts` / `a.tsx`): `fileRefOf` keeps only the retired files'.
            const ids = new Set(fileRefs);
            const lister = this.index!.ids;
            if (lister) {
                for (const ref of gone) for (const id of lister.call(this.index, ref)) if (gone.has(fileOfCardId(id))) ids.add(id);
            } else {
                // An index without `ids` (a host's own): fall back to the ids this session knows, and say the persisted ones may stay.
                for (const id of this.meta.keys()) if (gone.has(fileOfCardId(id))) ids.add(id);
                this.o.onError?.(new Error('knowledge index lists no ids: only the cards this session upserted were removed for retired sources'));
            }
            await this.removeNow(ids);
        })).then(() => this.scheduleIdle(), (e: unknown) => this.o.onError?.(e));
    }

    async digest(): Promise<string> {
        return this.read((index) => index.digest());
    }

    async size(): Promise<number> {
        return this.read((index) => index.size());
    }

    async flush(): Promise<void> {
        await this.ready();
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
        if (this.provisional.size > 0 || !this.o.path || !this.o.files) return;
        const index = this.index!;
        const digest = index.digest();
        if (digest === this.persisted) return;
        await writeIndexAtomic(this.o.files, this.o.path, index.serialize(), digest);
        this.persisted = digest;
    }
}

/** One root's index over the host's ports. The host keeps one per root id. */
export function createHostKnowledgeIndex(options: HostIndexOptions): HostKnowledgeIndexCore {
    return new HostIndex(options);
}
