/**
 * The workspace repository's root, indexed on first use FROM THE CODE PACK
 * (docs/done/2026-11.md, deterministic knowledge index archive, "Where it runs"): the host's warm
 * definition index (`WorkspaceSymbolIndex.filesUnder()` — paths and symbols, no file read)
 * goes through the code pack's OWN parser (`codeParser().extract`: the file node, its area,
 * its exported symbols as exact keys) → memory's `buildGraph` → `toCards`. No card is
 * derived here.
 *
 * `buildGraph` caps a graph at `MAX_NODES_CAP` (a view's limit), so files are built in
 * chunks of whole areas, in path order — deterministic, and nothing is truncated away. A
 * file gone since the last seed is removed from the index.
 */

import { compareStr, MAX_NODES_CAP, type Extracted, type KnowledgeGraph, type KnowledgePack, type NodeRef, type PartitionRegistry, type StoredFact, type StoredRelation } from '@seanhogg/builderforce-memory/knowledge';
import { CONTENT_HASH_FIELD, hashText, type SourceDocument } from '@seanhogg/builderforce-memory/ingest';
import type { CodeSymbol } from '@builderforce/code/parse';
import { buildCodeGraph } from '../codeGraph.js';
import { isCodePath } from '../codePack.js';
import { knowledgePacks } from '../knowledgePacks.js';
import { mapYielding } from '../yieldLoop.js';
import type { HostKnowledgeIndexCore, StagedGraph } from './contract.js';

/** Files per graph: headroom under `MAX_NODES_CAP` for the nodes `buildGraph` adds. */
export const SEED_CHUNK_FILES = Math.floor(MAX_NODES_CAP * 0.75);

export interface SymbolFile {
    path: string;
    symbols: readonly CodeSymbol[];
}

/** The code files in path order and the per-file extract of the code pack's parser, shared by the sync and the yielding loops. */
function symbolExtractor(rootId: string, files: readonly SymbolFile[], partitions?: PartitionRegistry): { sorted: SymbolFile[]; one: (f: SymbolFile) => Extracted | undefined } {
    const byPath = new Map(files.map((f) => [f.path, f.symbols] as const));
    const [codePack] = knowledgePacks({ symbolsOf: (path) => byPath.get(path) ?? [], ...(partitions ? { partitions } : {}) });
    const parser = codePack!.parsers[0]!;
    const ctx = { rootId, knownKeys: new Map<string, NodeRef>(), resolvePath: () => undefined };
    return {
        sorted: files.filter((f) => isCodePath(f.path)).sort((a, b) => compareStr(a.path, b.path)),
        one: (f) => {
            // The symbols ARE what the card is made of: their hash stands in for the content's.
            const source: SourceDocument = {
                id: f.path, tenantId: 'local', content: { kind: 'text', text: '' },
                metadata: { [CONTENT_HASH_FIELD]: hashText(JSON.stringify(f.symbols.map((s) => [s.name, s.kind, s.exported]))) },
            };
            return parser.extract?.(source, [], ctx) ?? undefined;
        },
    };
}

/** The code pack's Extracted for each code file, from its indexed symbols. */
export function extractFromSymbols(rootId: string, files: readonly SymbolFile[], partitions?: PartitionRegistry): Extracted[] {
    const { sorted, one } = symbolExtractor(rootId, files, partitions);
    return sorted.flatMap((f) => one(f) ?? []);
}

/**
 * {@link extractFromSymbols} releasing the event loop between slices (the host's thread is also the editor's). Null when aborted.
 * `pause` is `mapYielding`'s yield (default its time-budgeted one); a test injects one to count the yields.
 */
export async function extractFromSymbolsYielding(
    rootId: string, files: readonly SymbolFile[], partitions?: PartitionRegistry, signal?: AbortSignal, pause?: () => Promise<void>,
): Promise<Extracted[] | null> {
    const { sorted, one } = symbolExtractor(rootId, files, partitions);
    const out = await mapYielding(sorted, one, signal, pause);
    return out === null ? null : out.flatMap((e) => e ?? []);
}

/** Whole areas per chunk, in order; an area larger than a chunk is split. */
export function chunkByArea(extracted: readonly Extracted[], size: number = SEED_CHUNK_FILES): Extracted[][] {
    const areas = new Map<string, Extracted[]>();
    for (const ex of extracted) {
        const area = ex.nodes[0]?.area ?? '';
        const list = areas.get(area) ?? [];
        list.push(ex);
        areas.set(area, list);
    }
    const chunks: Extracted[][] = [];
    let current: Extracted[] = [];
    for (const area of [...areas.keys()].sort(compareStr)) {
        const members = areas.get(area)!;
        if (current.length > 0 && current.length + members.length > size) {
            chunks.push(current);
            current = [];
        }
        for (const ex of members) {
            if (current.length >= size) {
                chunks.push(current);
                current = [];
            }
            current.push(ex);
        }
    }
    if (current.length > 0) chunks.push(current);
    return chunks;
}

/** The direct builder can be replaced in tests. The editor injects its worker through the registry. */
let codeGraphSeam: ((args: CodeGraphArgs) => KnowledgeGraph) | undefined;
export interface CodeGraphArgs { rootId: string; extracted: Extracted[]; facts: StoredFact[]; relations: StoredRelation[]; packs: KnowledgePack[]; maxNodes: number }
/** Replaces {@link seedCodeCards}'s graph builder (tests; a host that builds in a worker). Returns the restore. */
export function setCodeGraphSeam(seam: (args: CodeGraphArgs) => KnowledgeGraph): () => void {
    const prior = codeGraphSeam;
    codeGraphSeam = seam;
    return () => { codeGraphSeam = prior; };
}

const buildGraph = (args: CodeGraphArgs): KnowledgeGraph =>
    codeGraphSeam ? codeGraphSeam(args) : buildCodeGraph(
        { rootId: args.rootId, extracted: args.extracted, facts: args.facts, relations: args.relations, packs: args.packs },
        { maxNodes: args.maxNodes },
    );

/** Plain data for one area chunk; the receiving worker creates its own code pack functions. */
export interface SeedGraphRequest {
    rootId: string;
    extracted: Extracted[];
    partitions?: PartitionRegistry;
}

export type SeedGraphBuilder = (request: SeedGraphRequest, signal?: AbortSignal) => Promise<KnowledgeGraph>;

export function buildSeedGraph({ rootId, extracted, partitions }: SeedGraphRequest): KnowledgeGraph {
    const packs = knowledgePacks(partitions ? { partitions } : {});
    return buildGraph({ rootId, extracted, facts: [], relations: [], packs, maxNodes: MAX_NODES_CAP });
}

/**
 * Upserts the code cards for `files` and removes the cards of files no longer present
 * (`previous` is the last seed's ids). Returns this seed's ids, for the next one — the
 * caller's checkpoint, advanced only when the refresh committed (MEM-09): every chunk's
 * graph is staged first and the index commits them and the removals as one revision
 * (`commitGraphs`), so a failure at any chunk rejects with the last complete revision
 * still the one every read sees.
 */
export async function seedCodeCards(
    index: HostKnowledgeIndexCore,
    files: readonly SymbolFile[],
    opts: { partitions?: PartitionRegistry; previous?: ReadonlySet<string>; signal?: AbortSignal; build?: SeedGraphBuilder } = {},
): Promise<Set<string>> {
    const rootId = index.rootId;
    const extracted = await extractFromSymbolsYielding(rootId, files, opts.partitions, opts.signal);
    if (extracted === null) return new Set(opts.previous ?? []);
    const seen = new Set<string>();
    const staged: StagedGraph[] = [];
    for (const chunk of chunkByArea(extracted)) {
        if (opts.signal?.aborted) return new Set(opts.previous ?? []);
        const request = { rootId, extracted: chunk, ...(opts.partitions ? { partitions: opts.partitions } : {}) };
        const graph = opts.build ? await opts.build(request, opts.signal) : buildSeedGraph(request);
        if (opts.signal?.aborted) return new Set(opts.previous ?? []);
        const keys = new Map<string, string[]>();
        for (const ex of chunk) {
            for (const { ref, key } of ex.keys) keys.set(ref, [...(keys.get(ref) ?? []), key]);
        }
        for (const n of graph.nodes) seen.add(n.ref);
        staged.push({ graph, extraKeys: keys });
    }
    const gone = [...(opts.previous ?? [])].filter((id) => !seen.has(id));
    await index.commitGraphs(staged, gone);
    return seen;
}
