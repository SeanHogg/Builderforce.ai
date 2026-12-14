/**
 * What crosses between the extension host and its knowledge GRAPH worker (`graphWorker.ts` ⇄ `graphWorkerEntry.ts`): every
 * graph build in the VSIX, as plain, BOUNDED data. Never `vscode`, never a function (a `FindingsProvider`, a pack) — the worker
 * rebuilds the packs from the layer registry and reads the root's facts from the folder's SQLite file itself.
 *
 *   - `stored`: the knowledge view's graph and a run delta's side (`buildStoredGraph`). The request names the folder and the
 *     root; the worker opens the folder's knowledge file through its OWN read-only connection, so the repository's extracts
 *     never cross. Only the knobs cross (focus, node cap, the side's hash overrides, the index's near-duplicate pairs).
 *   - `seed`: the workspace index's symbol-derived extracts, sent in bounded parts and built into a full code graph.
 *   - `pack`: a loaded knowledge pack's graph (a read-only pack root, the pack's index cards); the worker reads the `.bfpack`
 *     file by its path.
 *   - `extracted`: the PreFetch code actions' graph over an analysis the host already holds (`codeGraphFindings`); its
 *     `extracted` goes host → worker as bounded parts, and only the findings and placed layers come back.
 *
 * Results scale with the repository (the outline lists every file, findings span the whole graph), so the large arrays come
 * back as bounded parts (`workers/boundedTransfer.ts`) and a result past the transfer budget is refused by the worker with
 * {@link GRAPH_RESULT_OVER_BUDGET} — the giant message is never built on either side.
 */

import type { SeedGraphRequest } from "@builderforce/agent-tools/knowledge-index";
import type { CodeGraphFindings, GraphCounts } from "@builderforce/agent-tools/knowledge";
import type { Extracted, KnowledgeGraph, PartitionRegistry, SimilarPair } from "@seanhogg/builderforce-memory/knowledge";
import { RESULT_OVER_BUDGET, type TransferPart } from "../workers/boundedTransfer";
import type { LastSeenWriteReport } from "./knowledgeLastSeen";
import type { KnowledgeScopeRow } from "./knowledgeProtocol";

/** One root's stored graph (`buildStoredGraph` over the folder's knowledge file). */
export interface StoredGraphRequest {
  kind: "stored";
  /** The workspace folder whose `.builderforce/cache/knowledge/index.sqlite` the worker opens read-only. */
  folderPath: string;
  rootId: string;
  /** The code pack's layer registry (`readPartitions`); absent ⇒ the default layers. */
  partitions?: PartitionRegistry;
  nearDuplicates?: SimilarPair[];
  focus?: string[];
  maxNodes?: number;
  /** A run-delta side: root-relative path → the content hash to read instead (`null`: absent on this side). */
  hashOverrides?: Map<string, string | null>;
  /** The graph is for the knowledge VIEW (host → webview): bounded (`graphBudget.ts`) before it leaves the build. */
  view?: boolean;
  /**
   * A view load only: the {@link graphVersionOf} of the graph the view already holds. A build that comes to that version
   * answers `unchanged` and sends nothing (a reopen costs the host no payload).
   */
  knownVersion?: string;
  /** A FULL view load only: the worker writes the last-seen file itself (`knowledgeLastSeen.ts`, as a delta), so the host never serialises the graph. */
  lastSeen?: { storageDir: string; key: string; scopes: KnowledgeScopeRow[] };
}

/** The code actions' graph over an analysis the host holds (`codeGraphFindings`). */
export interface ExtractedGraphRequest {
  kind: "extracted";
  rootId: string;
  partitions: PartitionRegistry;
  /** Crosses host → worker as bounded parts ({@link EXTRACTED_REQUEST_ARRAYS}). */
  extracted: Extracted[];
}

/** A loaded pack's graph (`packGraph`): the worker reads and parses the `.bfpack` file itself, so nothing of the pack crosses. */
export interface PackGraphRequest {
  kind: "pack";
  file: string;
  focus?: string[];
  maxNodes?: number;
  /** The graph is for the knowledge VIEW: bounded before it leaves the build. Absent for the pack's cards and index. */
  view?: boolean;
}

/**
 * The last-seen file's READ, in the worker (AE-G077): the worker reads the file (and its delta log), and the graph in it crosses as
 * bounded parts like a view load's, so the host never parses the file. Answered with `done` (summary carries `seen`) or `miss`.
 */
export interface LastSeenReadRequest {
  kind: "lastSeenRead";
  storageDir: string;
  key: string;
}

export type GraphBuildRequest = StoredGraphRequest | (SeedGraphRequest & { kind: "seed" }) | ExtractedGraphRequest | PackGraphRequest | LastSeenReadRequest;

/** What each request answers (a last-seen read has its own answer, {@link ViewBuildAnswer}-shaped; it never goes through `runGraphBuild`). */
export type GraphBuildResult<R extends GraphBuildRequest> = R extends ExtractedGraphRequest ? CodeGraphFindings : KnowledgeGraph | null;

/** The stable code of a result over the transfer budget (a permanent failure for that build). */
export const GRAPH_RESULT_OVER_BUDGET = `graph_${RESULT_OVER_BUDGET}`;
/** The worker could not open the folder's knowledge file (no `node:sqlite` in this runtime, a locked or newer file). */
export const GRAPH_STORE_UNAVAILABLE = "graph_store_unavailable";

/** The arrays of a request that scale with the repository: they cross as bounded parts. */
export const EXTRACTED_REQUEST_ARRAYS = ["extracted"] as const;
/** The arrays of a stored graph that scale with the repository (the outline lists every file of the whole graph). */
export const GRAPH_RESULT_ARRAYS = ["nodes", "edges", "findings", "outline.files", "outline.links"] as const;
/** The arrays of the code actions' answer. */
export const CODE_GRAPH_RESULT_ARRAYS = ["findings", "placed"] as const;

/** The result arrays of a request's kind. */
export const resultArraysOf = (kind: GraphBuildRequest["kind"]): readonly string[] => (kind === "extracted" ? CODE_GRAPH_RESULT_ARRAYS : GRAPH_RESULT_ARRAYS);

/**
 * A 53-bit string hash (cyrb53) of `text`, base 36. Not cryptographic: it tells two graphs' contents apart, nothing more. Pure
 * arithmetic, so this protocol module (which the webview also imports) needs no `node:crypto`.
 */
export function contentFingerprint(text: string): string {
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  for (let i = 0; i < text.length; i += 1) {
    const ch = text.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36);
}

/**
 * What identifies a built view graph: its scope digest, its counts and a fingerprint of its CONTENT (nodes, edges, findings), so a
 * change that keeps every count (a finding's status or text, a node's importance) still moves the version. Equal versions ⇒ the
 * picture the view holds is this one. The worker computes it; the view sends back the one it last received
 * (`StoredGraphRequest.knownVersion`).
 */
export function graphVersionOf(graph: Pick<KnowledgeGraph, "scope" | "stats" | "findings" | "nodes" | "edges">): string {
  const { scope, stats } = graph;
  const content = contentFingerprint(JSON.stringify([graph.nodes, graph.edges, graph.findings]));
  return `${scope.digest}:${stats.nodes}:${stats.edges}:${stats.sources}:${stats.stale}:${graph.findings.length}:${stats.truncated ? 1 : 0}:${content}`;
}

/** What a view build tells the host about the graph it forwarded (the head's arrays are empty: these are the counts the host needs). */
export interface ViewGraphSummary {
  version: string;
  digest: string;
  nodes: number;
  edges: number;
  sources: number;
  truncated: boolean;
  /** `graphCounts` of the whole graph (the sync status's last-built). */
  counts: GraphCounts;
  /** How the worker's last-seen write ended (a full load only). */
  lastSeen?: LastSeenWriteReport;
  /** Set on a last-seen READ: the record's scopes and root, which travel with the head. */
  seen?: { scopes: KnowledgeScopeRow[]; rootId: string };
}

/** A last-seen read's answer: nothing remembered (and why), or the head of the remembered graph (its arrays crossed as parts). */
export type LastSeenAnswer = { miss: string } | { head: KnowledgeGraph; summary: ViewGraphSummary };

/** A view build's answer: the version the view holds is current, or the head of a graph whose arrays crossed as parts. */
export type ViewBuildAnswer = { unchanged: true; version: string } | { unchanged: false; head: KnowledgeGraph; summary: ViewGraphSummary };

/**
 * Host → worker: a request's parts first, then `build` completes it. One request at a time. `clearLastSeen`: the host signed out
 * and removed the last-seen files, so the worker forgets the reference states its next delta would be written against.
 */
export type GraphWorkerMessage = TransferPart | { type: "build"; id: number; request: GraphBuildRequest } | { type: "clearLastSeen"; storageDir: string };

/**
 * Worker → host: the result's parts first, then `done` (or `unchanged`, or `error`), naming the request. A view load's last-seen
 * write runs AFTER `done` (the reply never waits for the disk): its outcome arrives later as `lastSeenReport`, for the same id.
 */
export type GraphWorkerReply =
  | TransferPart
  | { type: "done"; id: number; result: KnowledgeGraph | CodeGraphFindings | null; summary?: ViewGraphSummary }
  | { type: "unchanged"; id: number; version: string }
  | { type: "miss"; id: number; reason: string }
  | { type: "lastSeenReport"; id: number; report: LastSeenWriteReport }
  | { type: "error"; id: number; error: string; code?: string };
