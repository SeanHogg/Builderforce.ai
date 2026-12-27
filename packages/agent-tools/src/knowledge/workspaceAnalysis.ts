/**
 * knowledge/workspaceAnalysis.ts — ONE perception of a workspace for the code pack (PRD 38
 * §4.5), shared by the review runner (`workspaceCodeAnalyzers`) and the PreFetch code-pack
 * executors (`dup.check`, `deps.cycles`, `deadcode.check`, `arch.boundaries`):
 *
 *   • the existing analyzer runner (`runCodeAnalysis`: the import graph, jscpd, knip);
 *   • the repo map's file reference graph (`@builderforce/code/graph`), read through the
 *     surface's own `repoRead` and fed in as `repoGraph`, so in-process graphs carry the
 *     `references` edges the API builds for linked repositories.
 *
 * Both run at most once per tree: the result is cached per sha (HEAD + a digest of the
 * dirty state — `workspaceFingerprint`), per root, folder and layer registry, with concurrent
 * askers sharing one run (stopped only when every asker has stopped). A stopped run is not
 * kept; a run with a failed analyzer, or on a tree git cannot identify (no repository), is
 * kept briefly so the actions that follow do not run the analyzers again.
 *
 * The repo map is not imported here: the host hands in {@link RepoGraphPort} (`@builderforce/code/graph`
 * exports a ready one, `repoMapPort`), which keeps this Worker-safe knowledge surface free of the map's
 * dependencies and lets a test count the reads. With the port's `createIndex`, the map is held per
 * workspace read and scope (`RepoMapIndexes`, a bounded set of scopes): a re-read re-extracts only the files whose revision changed.
 */

import { hashText } from '@seanhogg/builderforce-memory/ingest';
import type { PartitionRegistry } from '@seanhogg/builderforce-memory/knowledge';
import type { CapabilityProvider } from '../capabilities.js';
import type { CodeAnalysisSnapshot } from '../codeAnalysis.js';
import type { AnalyzeCodebaseOptions } from '../codeAnalysisTool.js';
import { createAnalysisProgress, type AnalysisProgress, type CodeAnalyzerProgress } from './analysisProgress.js';
import { runCodeAnalysis } from './codeAnalyzers.js';
import type { SerializedRepoGraphShape } from './codeExtracted.js';
import { isSkippedPath, MAX_LISTED_FILES } from './fsDirectorySource.js';
import { reviewIgnore } from './graphIgnore.js';
import { GraphReadTally, type GraphFileReads } from './graphReads.js';
import { folderPrefix, underFolder } from './rootRelative.js';
import { analysisKeep } from './analysisRetention.js';
import { createShaCache } from './shaCache.js';
import { fingerprintSha, forgetWorkspaceFingerprints, workspaceFingerprint, type WorkspaceFingerprint } from './workspaceFingerprint.js';

/** One build of the repo graph, file by file (`RepoGraphBuilder`, or one pass of a `RepoMapIndex`). */
interface RepoGraphBuild {
    addFile(path: string, content: string): boolean;
    build(): SerializedRepoGraphShape;
    /** A pass that will not build (stopped) is closed with it. */
    end?(): void;
}

/** What the repo map offers, structurally (`RepoGraphBuilder` + `isMapCandidate`, and `RepoMapIndex`). */
export interface RepoGraphPort {
    create(): RepoGraphBuild;
    /**
     * The incremental form (`RepoMapIndexes`): {@link readRepoGraph} keeps one per workspace read; it holds a bounded set of
     * scope folders, so a re-read re-extracts only files whose revision changed. `pass(scope)` is null while another pass of that
     * scope is open. Absent ⇒ a fresh build per read.
     */
    createIndex?(): { pass(scope: string): (RepoGraphBuild & { end(): void }) | null };
    accepts(path: string, size: number): boolean;
}

type HeldIndexes = ReturnType<NonNullable<RepoGraphPort['createIndex']>>;

/** The incremental repo maps, per port and then per workspace read (the capability object, never a path string). */
const graphIndexes = new WeakMap<RepoGraphPort, WeakMap<object, HeldIndexes>>();

/** This read's build: a pass of the workspace's held index for `scope` when the port has one (and no other pass is open), else a fresh builder. */
function graphBuild(port: RepoGraphPort, read: object, scope: string): RepoGraphBuild {
    if (!port.createIndex) return port.create();
    let byRead = graphIndexes.get(port);
    if (!byRead) graphIndexes.set(port, (byRead = new WeakMap()));
    let indexes = byRead.get(read);
    if (!indexes) byRead.set(read, (indexes = port.createIndex()));
    return indexes.pass(scope) ?? port.create();
}

/** The bytes of any one file the repo graph reads (the map's own cap). There is no cap on the NUMBER of files. */
const MAX_GRAPH_FILE_BYTES = 256 * 1024;
/** Files read at once. */
const READ_BATCH = 16;
/** A glob, so the listing returns EVERY file — without one a big repo answers with a folder summary. */
const ALL_FILES_GLOB = '**/*';
/** THE keep policy of every cache of analyses lives in `analysisRetention.ts`; this is its door for the callers that import it from here. */
export { analysisKeep, FAILED_RETAIN_MS } from './analysisRetention.js';

/** What the repo graph's reads account for: the files the review lists and the repo map would read. ONE definition (the graph's own read, and a host that rebuilds the reads after a thread hop). */
export const graphAcceptsOf = (port: Pick<RepoGraphPort, 'accepts'>) => (path: string): boolean => !isSkippedPath(path) && port.accepts(path, 0);

export interface WorkspaceAnalysisDeps {
    /** The surface's capabilities — `shell` runs the analyzers, `repoRead` feeds the repo graph. */
    caps: CapabilityProvider;
    /** The knowledge root this analysis is for: part of its identity in the cache. */
    rootId?: string;
    partitions?: PartitionRegistry;
    /** Workspace-relative folder to analyse (a reviewed sub-folder); absent ⇒ the whole tree. */
    path?: string;
    /** The repo map; absent ⇒ no `references` edges (the analyzers' imports still draw the graph). */
    repoGraph?: RepoGraphPort;
    /** Told when the analysis is partial (a truncated listing). */
    onWarn?(message: string): void;
    /** Told which files the repo graph read and left out (by reason), root-relative: the systems record assigns them to systems. */
    onReads?(reads: GraphFileReads): void;
    /**
     * Progress of the run THIS call starts: repo-graph file reads plus one unit per analyzer tool. A call that
     * joins a run already in flight (see the cache) gets none.
     */
    onProgress?(progress: CodeAnalyzerProgress): void;
    /**
     * THE L3 result cache shared with the run delta (`delta/adapters/l3Cache.ts`): the three analyzers read their result
     * for this tree from it and write fresh ones to it, under the same key and shape the run delta uses — so a delta reuses
     * this pass's results for the base commit's tree, and this pass a delta's. The in-memory per-sha cache below remains
     * only for what that store does not hold: the repo map's graph, and one shared run for concurrent askers.
     */
    l3?: AnalyzeCodebaseOptions['l3'];
    launcher?: AnalyzeCodebaseOptions['launcher'];
    /**
     * The person asked to analyse again: the per-sha cache below is not served — this run replaces its entry (and askers of
     * the key meanwhile join it). The caller makes `l3` write-only for the same ask.
     */
    fresh?: boolean;
    /**
     * The identity of the tree the caller has ALREADY computed: the review plan's Merkle root (`ReviewPlan.merkleRoot`, every path and
     * content hash). {@link workspaceAnalysisKey} keys on it and asks git nothing — no status, no working-tree write, no hashing of the
     * tree on this thread — so a root git cannot name (no repository) is cached too. Absent ⇒ the git fingerprint, as before.
     */
    treeDigest?: string;
}

export interface WorkspaceAnalysis {
    snapshot: CodeAnalysisSnapshot | null;
    repoGraph: SerializedRepoGraphShape | null;
    /** Which files the repo graph read, and skipped by reason (absent when no graph was read). */
    graphReads?: GraphFileReads;
}

/**
 * The repo map's file graph over `path`, read through `repoRead`; null when it cannot list files. A truncated listing gives a
 * partial graph, said so via `onWarn`. `onScope` is told the source files of the scope (the analyzers' scope too) and whether
 * the listing was cut short.
 */
export async function readRepoGraph(
    deps: Pick<WorkspaceAnalysisDeps, 'caps' | 'path' | 'repoGraph' | 'onWarn' | 'onReads'> & {
        progress?: AnalysisProgress;
        onScope?(scope: { files: number; listingTruncated: boolean }): void;
        /** What the held index is kept per (default `caps.repoRead`): a caller that wraps the read per call names the stable one it wraps. */
        indexKey?: object;
        /** Charge successful reads in listing order, regardless of completion order. */
        byteBudget?: { maxTotalBytes: number; maxFileBytes: number; size(content: string): number; onLimit(): void };
    },
    signal?: AbortSignal,
): Promise<SerializedRepoGraphShape | null> {
    const read = deps.caps.repoRead;
    const port = deps.repoGraph;
    if (!read || !port) { deps.progress?.plan(0); return null; }
    // Every file: the graph streams the list, so it is not held to the model-facing listing's cap.
    const listed = await read.listFiles(deps.path || undefined, ALL_FILES_GLOB, { unbounded: true }).catch(() => undefined);
    if (!listed?.ok || !listed.paths) { deps.progress?.plan(0); return null; }
    if (listed.truncated) deps.onWarn?.(`The file listing was truncated at ${listed.paths.length} files: the repo graph is partial.`);
    const prefix = folderPrefix(deps.path);
    const rootRel = (p: string): string => underFolder(p, prefix) ?? p;
    const all = listed.paths.map((p) => p.replace(/\\/g, '/'));
    // What the review excludes (`.gitignore`, `.builderforce/ignore`) is not a file node of the map either.
    const ignored = await reviewIgnore(read, prefix, all.map(rootRel));
    const tally = new GraphReadTally();
    const paths = all.filter((p) => !isSkippedPath(p) && port.accepts(p, 0) && !ignored(rootRel(p)));
    deps.onScope?.({ files: paths.length, listingTruncated: !!listed.truncated });
    // Files are read in bounded concurrent batches and fed to the builder in listing order,
    // which keeps only what it parsed (imports, symbols), so memory follows the graph, not the source.
    deps.progress?.plan(paths.length);
    // Opened only now, right before the try that closes it: nothing between the two can throw and leave the pass open.
    const builder = graphBuild(port, deps.indexKey ?? read, prefix);
    const budget = deps.byteBudget;
    let remaining = budget?.maxTotalBytes ?? Infinity;
    try {
        for (let i = 0; i < paths.length; i += READ_BATCH) {
            if (signal?.aborted) return null;
            if (budget && remaining === 0) {
                budget.onLimit();
                if (deps.onReads) for (const path of paths.slice(i)) tally.skip(rootRel(path), 'too-large');
                break;
            }
            const batch = await Promise.all(paths.slice(i, i + READ_BATCH).map((p) => read.readFile(p).catch(() => undefined)));
            batch.forEach((file, j) => {
                const path = rootRel(paths[i + j]!);
                if (!file?.ok || typeof file.content !== 'string') tally.skip(path, 'unreadable');
                else if (file.truncated || file.content.length > MAX_GRAPH_FILE_BYTES) {
                    budget?.onLimit();
                    tally.skip(path, 'too-large');
                }
                else {
                    if (budget) {
                        const size = budget.size(file.content);
                        if (size > budget.maxFileBytes || size > remaining) {
                            budget.onLimit();
                            return tally.skip(path, 'too-large');
                        }
                        remaining -= size;
                    }
                    if (builder.addFile(paths[i + j]!, file.content)) tally.read(path);
                    else tally.skip(path, 'unsupported');
                }
            });
            deps.progress?.filesRead(batch.length, rootRel(paths[i + batch.length - 1]!));
        }
        // Which system a file is in is the systems record's to say (it detects them once); files the listing never reached it counts as unlisted.
        deps.onReads?.(tally.result(graphAcceptsOf(port)));
        return builder.build();
    } finally {
        // A pass of the held index that stopped (or threw) before it built is closed, so the next read can use the index.
        builder.end?.();
    }
}

/** What the cache holds: the analysis, and how long it is worth holding. */
interface Held {
    analysis: WorkspaceAnalysis;
    /** undefined ⇒ for good (the key is the content); 0 ⇒ not at all. */
    retainMs?: number;
}

const cache = createShaCache<Held>({
    keep: (held) => (held.retainMs === 0 ? false : held.retainMs ?? true),
});

/** How many analyses (scopes, layers) one root keeps, and how many the cache holds across roots: one root's scopes never push out another's. */
export const ANALYSES_PER_ROOT = 2;
export const ANALYSES_IN_ALL = 6;

/** The root a cache key (`workspaceAnalysisKey`: sha|root|…) belongs to: the group of the per-root bound. A key of no known shape is its own group. */
export const analysisKeyRoot = (key: string): string => key.split('|')[1] ?? key;

/** Forget cached analyses (tests; a host that knows the tree changed under the same sha). */
export function forgetWorkspaceAnalyses(): void {
    cache.clear();
    forgetWorkspaceFingerprints();
}

function partitionsDigest(partitions: PartitionRegistry | undefined): string {
    try { return partitions ? hashText(JSON.stringify(partitions)).slice(0, 12) : '-'; } catch { return '?'; }
}

/** Where a key is scoped: the root, the folder inside the repository, the reviewed sub-folder, the layers, the repo map. */
function scopeOf(deps: WorkspaceAnalysisDeps, fp: Pick<WorkspaceFingerprint, 'prefix'>): string[] {
    return [deps.rootId ?? '-', fp.prefix || '.', deps.path || '.', partitionsDigest(deps.partitions), deps.repoGraph ? 'g' : '-'];
}

/** The cache key for this tree and scope; null ⇒ the tree cannot be identified. */
export async function workspaceAnalysisKey(deps: WorkspaceAnalysisDeps, signal?: AbortSignal): Promise<string | null> {
    if (deps.treeDigest) return [`t:${deps.treeDigest}`, ...scopeOf(deps, { prefix: '' })].join('|');
    const fp = await workspaceFingerprint({ caps: deps.caps, ...(signal ? { signal } : {}) });
    const sha = fingerprintSha(fp);
    return sha ? [sha, ...scopeOf(deps, fp)].join('|') : null;
}

export async function analyseWorkspace(deps: WorkspaceAnalysisDeps, signal?: AbortSignal): Promise<WorkspaceAnalysis> {
    const fp = await workspaceFingerprint({ caps: deps.caps, ...(signal ? { signal } : {}) });
    const sha = fingerprintSha(fp);
    // An unidentifiable tree (no git) is still held briefly, per root: several actions in a row share one run.
    const key = [sha ?? '~', ...scopeOf(deps, fp)].join('|');
    const held = await cache.getOrRun(key, async (shared) => {
        const ctx = { caps: deps.caps, ...(shared ? { signal: shared } : {}) };
        let graphReads: GraphFileReads | undefined;
        const progress = createAnalysisProgress(deps.onProgress);
        // The L3 analyzer scope (deps, clones, unused) is capped at MAX_LISTED_FILES source files: over it, or with a cut-short
        // listing, the analysis is partial. The repo map itself reads every file.
        let truncated = false;
        const onScope = (scope: { files: number; listingTruncated: boolean }): void => {
            if (scope.listingTruncated || scope.files > MAX_LISTED_FILES) truncated = true;
            if (scope.files > MAX_LISTED_FILES) deps.onWarn?.(`The analyzer scope holds ${scope.files} files, over the cap of ${MAX_LISTED_FILES}: the analysis is marked truncated.`);
        };
        const [measured, repoGraph] = await Promise.all([
            runCodeAnalysis(ctx, {
                ...(deps.launcher ? { launcher: deps.launcher } : {}),
                ...(deps.path ? { path: deps.path } : {}),
                ...(deps.partitions ? { partitions: deps.partitions } : {}),
                ...(deps.l3 ? { l3: deps.l3 } : {}),
                onToolStarted: (name) => progress.toolStarted(name),
                onToolSettled: (tool) => progress.toolSettled(tool),
            }),
            readRepoGraph({ ...deps, progress, onScope, onReads: (reads) => { graphReads = reads; deps.onReads?.(reads); } }, shared),
        ]);
        // A scope over the L3 cap is a partial analysis: the record says so, and comparability (C9) holds it not comparable.
        const snapshot = measured && truncated ? { ...measured, truncated: true as const } : measured;
        // A run every asker stopped did not finish: it must not report done === total.
        if (!shared?.aborted) progress.finish();
        // A run every asker stopped is nothing: neither part is trustworthy, and none is kept.
        if (shared?.aborted) return { analysis: { snapshot: null, repoGraph: null }, retainMs: 0 };
        if (snapshot === null) return { analysis: { snapshot, repoGraph, ...(graphReads ? { graphReads } : {}) }, retainMs: 0 };
        const keep = analysisKeep(snapshot, { identified: !!sha });
        return { analysis: { snapshot, repoGraph, ...(graphReads ? { graphReads } : {}) }, ...(typeof keep === 'number' ? { retainMs: keep } : {}) };
    }, signal, deps.fresh ? { fresh: true } : undefined);
    // The asker who stopped gets nothing, whoever else the run served.
    return signal?.aborted ? { snapshot: null, repoGraph: null } : held.analysis;
}
