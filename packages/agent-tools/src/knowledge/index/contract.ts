/**
 * The HOST knowledge index's contract (docs/done/2026-11.md, deterministic knowledge index archive,
 * "Where it runs") — what the editor and the on-prem runtime hold per reviewed root over
 * memory's deterministic engine (`@seanhogg/builderforce-memory/knowledge`):
 *
 *   - {@link HostKnowledgeIndex}: the PINNED surface the knowledge host (review runner,
 *     graph panel, stores) imports — search, near-duplicates, upsert from a graph;
 *   - {@link HostKnowledgeIndexCore}: that plus what this package's own consumers read
 *     (recall with one-hop expansion for `knowledge.ask` and the context pack);
 *   - the host's ports: its files ({@link KnowledgeIndexFiles}), its warm embedders
 *     ({@link WarmEmbedderSource}) and its idle scheduler.
 *
 * Pure: no fs, no model. Each host injects its own.
 */

import type { EmbedderPort, IndexHit, IndexTier, KnowledgeGraph, SimilarPair } from '@seanhogg/builderforce-memory/knowledge';

/** The pinned surface (clients/vscode/src/knowledge/index/hostKnowledgeIndex.ts re-exports it). */
export interface HostKnowledgeIndex {
    search(q: string, k?: number): Promise<IndexHit[]>;
    /**
     * Near-duplicate pairs touching `ids` (claims/entities): with what the index holds and
     * among themselves, deterministic. `texts` gives the text of ids not indexed yet (a
     * review's new claims), so they need not be indexed first.
     */
    similar(ids: string[], texts?: ReadonlyMap<string, string>): Promise<SimilarPair[]>;
    /** `src:` pairs, for `buildGraph`'s `input.nearDuplicates`. */
    nearDuplicates(): SimilarPair[];
    /**
     * The pairs of {@link nearDuplicates}, found in slices: on a large index the synchronous form holds the host's thread for
     * seconds. Undefined when they could not be found (reported): not the same as [], which says there are none.
     */
    nearDuplicatesCooperative?(): Promise<SimilarPair[] | undefined>;
    /** `toCards(g)` → upsert → compact when churn > 10% (on idle). */
    upsertFromGraph(g: KnowledgeGraph): Promise<void>;
    /** Drop the cards `similar` added for a review's unwritten claims (a review that stopped before its graph upsert). */
    discardProvisional(): Promise<void>;
}

/** What a hit is, for rendering: from the graph node it was carded from. */
export interface HitMeta {
    kind?: string;
    partition?: string;
    label?: string;
    /** The card text, for a short excerpt. */
    text?: string;
}

/** A hit with what the renderer shows; `path` is root-relative when the ref is a `src:` one. */
export interface RecalledHit extends IndexHit {
    path?: string;
    meta?: HitMeta;
    /** True when the hit came from one-hop graph expansion, not the search itself. */
    expanded?: boolean;
}

export interface Recall {
    /** The search's own hits, then their one-hop neighbours, in total order. */
    hits: RecalledHit[];
    /** The tiers that could run (dense only with a warm embedder of the stored fingerprint). */
    tiers: IndexTier[];
    digest: string;
}

/** One chunk of a refresh, staged before the commit: its graph and the extra exact keys per card (the code pack's exported symbols). */
export interface StagedGraph {
    graph: KnowledgeGraph;
    extraKeys?: ReadonlyMap<string, readonly string[]>;
}

export interface HostKnowledgeIndexCore extends HostKnowledgeIndex {
    readonly rootId: string;
    /** `search` plus one hop of graph neighbours (the knowledge graph's edges). */
    recall(q: string, opts?: { k?: number; hops?: 1 | 2 }): Promise<Recall>;
    /** Upsert a graph's cards with extra exact keys per card (the code pack's exported symbols). Unlike `upsertFromGraph`, it never settles a running review's provisional cards. */
    upsertGraph(g: KnowledgeGraph, extraKeys?: ReadonlyMap<string, readonly string[]>): Promise<void>;
    /**
     * One refresh as ONE revision (MEM-09): every staged graph's cards and the removal of `removeIds` land together, or none
     * do — a failure part-way (a card build, an engine write, the embedder) restores the revision before it and rejects, so
     * reads, the digest and the persisted file never see a half-applied refresh. Like `upsertGraph`, it settles no provisional card.
     */
    commitGraphs(batch: readonly StagedGraph[], removeIds?: readonly string[]): Promise<void>;
    /** Forget cards (a deleted file). */
    remove(ids: string[]): void;
    /**
     * Forget the cards of sources that no longer exist: each file ref (`src:<root>::<path>`) and the section cards of it this index
     * knows. The review's retire reaches the index through this (`ReviewIndexPort.removeSources`). Optional: a host index without it keeps its cards.
     */
    removeSources?(fileRefs: readonly string[]): void;
    digest(): Promise<string>;
    size(): Promise<number>;
    /** Run the idle pass now (re-embed on a fingerprint change, compact on churn, persist). Tests and shutdown. */
    flush(): Promise<void>;
}

/** The host's files: the workspace fs on the editor, the disk on-prem. Paths are absolute. */
export interface KnowledgeIndexFiles {
    /** The file's bytes, or undefined when it does not exist. Rejects on any other failure (a lock, a permission error), which the index treats as unreadable, never as absent. */
    read(path: string): Promise<Uint8Array | undefined>;
    write(path: string, bytes: Uint8Array): Promise<void>;
    /** Replaces `to` atomically. */
    rename(from: string, to: string): Promise<void>;
    mkdir(dir: string): Promise<void>;
    remove?(path: string): Promise<void>;
    /** The names of the files directly in `dir`; [] when it does not exist. Without it an interrupted rebuild's temp files stay. */
    list?(dir: string): Promise<string[]>;
    /** Creates `path` with `text` only when it does not exist (`wx`): whether THIS call created it. Without it two apps on one index take no lock (`indexLock.ts`). */
    createExclusive?(path: string, text: string): Promise<boolean>;
}

/** How a search weighs a model's vectors against its text matches (memory's `DenseRanking`; an earlier package has no such type and ignores it). */
export interface DenseRanking {
    rrfK: number;
    vectorWeight: number;
}

/** Vectors, and how many tokens of each text the model did not read (0: it read the whole text). */
export interface CountedVectors {
    vectors: Float32Array[];
    /** In the order of the texts; undefined: the engine does not say. */
    cutTokens?: readonly number[];
}

/** An `EmbedderPort` with what a host's own engine says besides the vectors. */
export interface HostEmbedderPort extends EmbedderPort {
    ranking?: DenseRanking;
    /** `embed`, with what was cut. Absent: nothing is known of it. */
    embedCounted?(texts: string[]): Promise<CountedVectors>;
}

/**
 * One embedder the host ALREADY runs. `warm()` is judged as the prefetch logprob port
 * judges it: a model is resident now — nothing is loaded on a request's path (a model the
 * host has on disk is loaded on idle first, `idleLoadedEmbedder`).
 */
export interface WarmEmbedderSource {
    /** The id of the declared chain link this source serves (`EMBEDDER_CHAIN`). */
    id: string;
    warm(): boolean;
    /** The port over the resident model; undefined when it went cold since `warm()`. */
    port(): EmbedderPort | undefined | Promise<EmbedderPort | undefined>;
}

/** Runs `task` once the host is idle; repeated calls before it runs coalesce. */
export type IdleScheduler = (task: () => Promise<void>) => void;
