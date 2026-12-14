/**
 * One graph build as PLAIN DATA ({@link GraphBuildRequest}) and the function that runs it — the body of the graph worker
 * (`graphWorkerEntry.ts`) and the in-thread fallback of its host (`graphWorker.ts`, no worker file in a test or a dev run).
 * It calls THE builders — agent-tools' `buildStoredGraph`, `packGraph` and `codeGraphFindings` — with the packs rebuilt from the layer
 * registry (`reviewPacks`: the build reads only the packs' layers and finding rules; their parsers and analyzers are the
 * review's), so a worker build and an in-thread build are the same build.
 *
 * Findings: memory's built-in knowledge rules and the code pack's (`unusedCodeRule` over `CODE_FACT_RULES`) are global rules
 * over the build's own graph, so the build computes them here, with no `FindingsProvider` — nothing of the host crosses.
 *
 * Runs inside a `worker_threads` worker: nothing here (nor anything it imports) may reach `vscode`.
 */

import { buildSeedGraph } from "@builderforce/agent-tools/knowledge-index";
import { buildStoredGraph, codeGraphFindings, graphCounts, packGraph, reviewPacks, type CodeGraphFindings } from "@builderforce/agent-tools/knowledge";
import type { KnowledgeGraph, KnowledgeStore } from "@seanhogg/builderforce-memory/knowledge";
import type { IngestManifest } from "@seanhogg/builderforce-memory/ingest";
import { graphVersionOf, type GraphBuildRequest, type GraphBuildResult, type LastSeenReadRequest, type StoredGraphRequest, type ViewGraphSummary } from "./graphBuildProtocol";
import { readLastSeen, writeLastSeen, type LastSeenWriteReport } from "./knowledgeLastSeen";
import { readPackFile } from "./packs/packFile";
import { boundGraph } from "./graphBudget";
import { viewKeyOf, type ViewGraphCache } from "./graphViewCache";

/**
 * A folder's knowledge, as a build reads it; undefined ⇒ the folder has no knowledge file (never reviewed). `releaseExtracted`,
 * when present, runs after each stored build: a long-lived store drops the bodies it read (they reload lazily).
 */
export type FolderStores = (folderPath: string) => {
  store: KnowledgeStore; manifest: IngestManifest; releaseExtracted?(): Promise<unknown>;
  /**
   * What the knowledge file looks like now (its files' sizes and times): equal signatures ⇒ nothing was committed between. Present
   * only where the store can say so cheaply (the worker's reader); absent ⇒ a view build is never answered from the cache.
   */
  signature?(): string | undefined;
} | undefined;

/** The build of `request`, in THIS thread, reading stored knowledge through `stores`. */
export async function runGraphBuild<R extends GraphBuildRequest>(request: R, stores: FolderStores): Promise<GraphBuildResult<R>> {
  const built = await buildOf(request, stores);
  return (isViewGraph(request, built) ? boundGraph(built) : built) as GraphBuildResult<R>;
}

/**
 * A knowledge VIEW load (`view: true` with a `knownVersion` or a `lastSeen`): the same build, then (1) its version against the
 * one the view holds — equal ⇒ `unchanged`, nothing else is done — and (2) for a full load, the last-seen file written HERE (a
 * delta, `knowledgeLastSeen.ts`), so the host serialises nothing. Null: no knowledge file for the folder.
 */
export async function runViewBuild(
  request: StoredGraphRequest, stores: FolderStores, options: ViewBuildOptions = {},
): Promise<ViewBuilt | { unchanged: true; version: string } | null> {
  const { graph, version } = (await cachedOrBuilt(request, stores, options.cache)) ?? {};
  if (!graph || version === undefined) return null;
  if (request.knownVersion === version) return { unchanged: true, version };
  const write = request.lastSeen ? () => writeLastSeenOf(request, graph) : undefined;
  // Inline (the host's fallback, a test): the summary carries the write's outcome. Deferred (the worker): the caller sends the reply
  // first and runs `writeLastSeen` after it, so the view never waits for the disk.
  const lastSeen = write && !options.deferLastSeen ? await write() : undefined;
  return {
    graph,
    summary: {
      version, digest: graph.scope.digest, nodes: graph.stats.nodes, edges: graph.stats.edges, sources: graph.stats.sources,
      truncated: !!graph.stats.truncated, counts: graphCounts(graph), ...(lastSeen ? { lastSeen } : {}),
    },
    ...(write && options.deferLastSeen ? { writeLastSeen: write } : {}),
  };
}

/** What a view build asks beyond the plain build. */
export interface ViewBuildOptions {
  /** The worker's cache of built view graphs: a request whose file signature is unchanged is answered from it, with no build. */
  cache?: ViewGraphCache;
  /** Do not write the last-seen file inside the build: hand back {@link ViewBuilt.writeLastSeen} for the caller to run after it replied. */
  deferLastSeen?: boolean;
}

/** A view build that carries a graph: the graph, its summary, and (deferred) the last-seen write still to run. */
export interface ViewBuilt {
  graph: KnowledgeGraph;
  summary: ViewGraphSummary;
  writeLastSeen?: () => Promise<LastSeenWriteReport>;
}

/** The last-seen write of a full load: its outcome (the write itself never throws). */
async function writeLastSeenOf(request: StoredGraphRequest, graph: KnowledgeGraph): Promise<LastSeenWriteReport> {
  const { storageDir, key, scopes } = request.lastSeen!;
  let report: LastSeenWriteReport | undefined;
  await writeLastSeen(storageDir, key, { scopes, rootId: request.rootId, graph }, (r) => { report = r; });
  return report ?? { outcome: "error", bytes: 0, ms: 0, error: "the last-seen write reported nothing" };
}

/** The view graph from the cache when the file is unchanged since it was built; else a fresh build (cached when the store can sign its file). */
async function cachedOrBuilt(request: StoredGraphRequest, stores: FolderStores, cache: ViewGraphCache | undefined): Promise<{ graph: KnowledgeGraph; version: string } | null> {
  // The signature is read BEFORE the build: a commit that lands during it makes the next request's signature differ, so it rebuilds.
  const signature = cache ? stores(request.folderPath)?.signature?.() : undefined;
  const key = signature !== undefined ? viewKeyOf(request) : undefined;
  if (cache && key !== undefined && signature !== undefined) {
    const hit = cache.get(key, signature);
    if (hit) return { graph: hit.graph, version: hit.version };
  }
  const graph = await runGraphBuild(request, stores);
  if (!graph) return null;
  const version = graphVersionOf(graph);
  if (cache && key !== undefined && signature !== undefined) cache.set(key, { signature, version, graph });
  return { graph, version };
}

/**
 * The last-seen file's read, in THIS thread (the graph worker's, or the host's fallback when there is no worker): the record
 * (the base with its delta log applied) and the summary the host needs, so the host never parses the file or holds the graph.
 */
export async function runLastSeenRead(request: LastSeenReadRequest): Promise<{ miss: string } | { graph: KnowledgeGraph; summary: ViewGraphSummary }> {
  const reasons: string[] = [];
  const record = await readLastSeen(request.storageDir, request.key, (reason) => reasons.push(reason));
  if (!record) return { miss: reasons[0] ?? "unreadable" };
  const { graph } = record;
  return {
    graph,
    summary: {
      version: graphVersionOf(graph), digest: graph.scope.digest, nodes: graph.stats.nodes, edges: graph.stats.edges, sources: graph.stats.sources,
      truncated: !!graph.stats.truncated, counts: graphCounts(graph), seen: { scopes: record.scopes, rootId: record.rootId },
    },
  };
}

/** Whether a request is a view load the {@link runViewBuild} answers (it asks for the version answer, the last-seen write, or both). */
export const isViewLoad = (request: GraphBuildRequest): request is StoredGraphRequest =>
  request.kind === "stored" && request.view === true && (request.knownVersion !== undefined || request.lastSeen !== undefined);

/**
 * A graph the knowledge VIEW reads (and so crosses to the host and the webview): bounded before it leaves the build
 * (`graphBudget.ts`). Only a request that says so (`view`): a run-delta side, a pack's cards and index, and the domain
 * proposal's whole graph read every edge and finding, so they stay whole.
 */
function isViewGraph(request: GraphBuildRequest, built: KnowledgeGraph | CodeGraphFindings | null): built is KnowledgeGraph {
  return built !== null && (request.kind === "stored" || request.kind === "pack") && request.view === true;
}

async function buildOf(request: GraphBuildRequest, stores: FolderStores): Promise<KnowledgeGraph | CodeGraphFindings | null> {
  if (request.kind === "lastSeenRead") throw new Error("a last-seen read is answered by runLastSeenRead, not a graph build");
  if (request.kind === "seed") return buildSeedGraph(request);
  if (request.kind === "extracted") return codeGraphFindings(request.rootId, request.extracted, request.partitions);
  if (request.kind === "pack") {
    return packGraph(await readPackFile(request.file), {
      ...(request.focus ? { focus: request.focus } : {}),
      ...(request.maxNodes ? { maxNodes: request.maxNodes } : {}),
    });
  }
  const opened = stores(request.folderPath);
  if (!opened) return null;
  try {
    return await buildStoredGraph({
      rootId: request.rootId, store: opened.store, manifest: opened.manifest,
      packs: reviewPacks(request.partitions ? { partitions: request.partitions } : {}),
      ...(request.nearDuplicates ? { nearDuplicates: request.nearDuplicates } : {}),
      ...(request.focus ? { focus: request.focus } : {}),
      ...(request.maxNodes ? { maxNodes: request.maxNodes } : {}),
      ...(request.hashOverrides ? { hashOverrides: request.hashOverrides } : {}),
    });
  } finally {
    await opened.releaseExtracted?.();
  }
}
