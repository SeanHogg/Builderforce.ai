/**
 * Runs every knowledge GRAPH build OFF the extension host's thread: ONE reused `worker_threads`
 * worker (`graphWorkerEntry.ts` → `out/knowledgeGraphWorker.js`), started beside the bundle and kept
 * for the process — contrast the L3 analysis (`l3Worker.ts`), ONE worker per job. The worker reads
 * the folder's knowledge file through its own read-only connection, so a synchronous build of a huge
 * repo never holds the extension host's thread and the repository's extracts never cross it.
 *
 *   - the host posts a plain {@link GraphBuildRequest} (`graphBuildProtocol.ts`); the worker posts
 *     the result back as bounded parts then a `done` head, reassembled here ({@link assembleBounded});
 *   - ONE build at a time, in arrival order: a build waits behind the one in flight (a view load and
 *     a run-delta side never build at once), each named by an id the replies echo;
 *   - an `extracted` request's large array crosses host → worker as bounded parts, then its `build`;
 *   - the caller's `AbortSignal` drops a queued build or terminates the worker under a running one —
 *     the build rejects with {@link GRAPH_BUILD_ABORTED}, so a superseded load never fails the view;
 *   - a worker crash (out-of-memory, an exit) rejects the build in flight and the NEXT build spawns
 *     a fresh worker — the host carries on;
 *   - the worker's heap is capped ({@link GRAPH_WORKER_HEAP_MB}) and one build may hold it at most
 *     {@link GRAPH_BUILD_MS}: past either the worker ends, the build rejects and the queue moves on;
 *   - no worker file (a test, a dev run before the bundle exists): the SAME build runs in this
 *     thread, through the host's own open store ({@link runGraphBuild} over {@link folderKnowledge}).
 *
 * Never imports `vscode`: the worker bundle must not reach it.
 */

import * as fs from "node:fs";
import * as path from "node:path";
import { Worker, type ResourceLimits } from "node:worker_threads";
import type { CodeGraphFindings } from "@builderforce/agent-tools/knowledge";
import type { KnowledgeGraph } from "@seanhogg/builderforce-memory/knowledge";
import { assembleBounded, isTransferPart, PartsReceiver, postBounded, type TransferPart } from "../workers/boundedTransfer";
import { folderKnowledge } from "./folderKnowledge";
import { UNTIMED, type LoadTimer } from "./knowledgeLoadTrace";
import {
  EXTRACTED_REQUEST_ARRAYS, GRAPH_RESULT_ARRAYS, CODE_GRAPH_RESULT_ARRAYS,
  type GraphBuildRequest, type GraphWorkerMessage, type GraphWorkerReply, type StoredGraphRequest, type ViewBuildAnswer,
  type LastSeenAnswer, type LastSeenReadRequest, type ViewGraphSummary,
} from "./graphBuildProtocol";
import { runGraphBuild, runLastSeenRead, runViewBuild, type FolderStores } from "./graphBuildJob";
import { GRAPH_BUILD_ABORTED, GRAPH_BUILD_TIMEOUT } from "./graphBuildErrors";
import type { LastSeenWriteReport } from "./knowledgeLastSeen";
import { forwardPart, postAwaiting, type PartSink } from "./graphPartForward";

export type { PartSink } from "./graphPartForward";

/** The bundle entry esbuild writes beside `out/extension.js`. */
export const GRAPH_WORKER_FILE = "knowledgeGraphWorker.js";
/** The reused worker's old-generation heap cap: a build that outgrows it dies alone, fast, instead of thrashing GC. */
export const GRAPH_WORKER_HEAP_MB = 4096;
/** Longest one build may hold the worker (under the bridge's 300 s call timeout): past it the worker is ended and the queue moves on. */
export const GRAPH_BUILD_MS = 180_000;

/** What the host uses of a `worker_threads` Worker (a test hands in its own). */
export interface GraphWorkerHandle {
  postMessage(message: unknown): void;
  on(event: "message" | "error" | "exit", listener: (value: any) => void): unknown;
  terminate(): Promise<number> | void;
}

/** Seams, for tests. */
export interface GraphWorkerSeams {
  /** The worker's script; `null` ⇒ none (run in this thread). Default: {@link GRAPH_WORKER_FILE} beside the bundle, when it exists. */
  file?: string | null;
  spawn?: (file: string, options: { resourceLimits: ResourceLimits }) => GraphWorkerHandle;
}

const codedError = (code: string): Error => Object.assign(new Error(code), { code });
const aborted = (): Error => codedError(GRAPH_BUILD_ABORTED);

/** The in-thread folder record for the fallback: the host's own open store and manifest. */
const hostFolderStores: FolderStores = (folderPath) => {
  const opened = folderKnowledge(folderPath);
  return { store: opened.store, manifest: opened.manifest };
};

const workerFile = (): string | null => {
  const file = path.join(__dirname, GRAPH_WORKER_FILE);
  return fs.existsSync(file) ? file : null;
};

/** The module-level seams a test overrides; the returned function restores them. */
let seams: GraphWorkerSeams = {};
export function useGraphWorkerSeams(overrides: GraphWorkerSeams): () => void {
  const prior = seams;
  seams = overrides;
  resetPool();
  return () => { seams = prior; resetPool(); };
}

interface ActiveWorker {
  handle: GraphWorkerHandle;
  /** The entry whose build this worker is running (undefined between builds). */
  current?: QueueEntry;
}

/** The ONE reused worker and the builds waiting for it (only the head runs). */
const pool: { worker: ActiveWorker | undefined; queue: QueueEntry[] } = { worker: undefined, queue: [] };
let nextId = 1;

const resetPool = (): void => {
  pool.worker = undefined;
  pool.queue = [];
};

interface QueueEntry {
  id: number;
  request: GraphBuildRequest;
  signal?: AbortSignal;
  parts: PartsReceiver;
  /** Times the host-side steps of this build (`send`, `assemble`) into the load's trace. */
  trace?: LoadTimer;
  /**
   * Set for a view load that forwards: each part of the result goes to this sink AS IT ARRIVES (the webview assembles them) and
   * is never kept here, so the host never holds the graph; `done` then resolves a {@link ViewBuildAnswer} (the head only).
   */
  forward?: PartSink;
  /** The posts `forward` returned that have not completed (an awaited webview post): `done` waits for them, a failed one ends the build. */
  posting: Set<Promise<unknown>>;
  /** For a view load: told how the worker's last-seen write ended, after `done` (a `lastSeenReport` for this build's id). */
  onLastSeen?: (report: LastSeenWriteReport) => void;
  resolve(result: unknown): void;
  reject(error: unknown): void;
  settled: boolean;
  /** Ends the build when it holds the worker past {@link GRAPH_BUILD_MS}. */
  timer?: ReturnType<typeof setTimeout>;
  settle(finish: () => void): void;
  onAbort(): void;
}

const resultArraysOf = (request: GraphBuildRequest): readonly string[] => (request.kind === "extracted" ? CODE_GRAPH_RESULT_ARRAYS : GRAPH_RESULT_ARRAYS);

/** The build's last-seen reports still to come (they arrive after `done`, when the entry is no longer current), by build id. */
const lastSeenTargets = new Map<number, (report: LastSeenWriteReport) => void>();

/** Hands one worker part to the entry's sink (`graphPartForward.ts`); a part the webview did not take ends the build. */
const forwardToEntry = (entry: QueueEntry, part: TransferPart): void => forwardPart(entry.forward!, part, entry.posting, (e) => {
  endInFlight(entry, e); // still running: the worker ends (its remaining parts would be dropped) and the next build respawns
  entry.settle(() => entry.reject(e)); // already answered by the worker, only the posts pending: the build fails all the same
});

/** Sends a request: an `extracted` array goes as bounded parts first, then `build` completes it. */
function sendRequest(worker: ActiveWorker, entry: QueueEntry): void {
  const send: (message: GraphWorkerMessage) => void = (m) => worker.handle.postMessage(m);
  // `send`: the host-thread cost of cloning the request (partitions, near-duplicate pairs) into the worker.
  (entry.trace ?? UNTIMED).phase("send", () => {
    if (entry.request.kind === "extracted") {
      const head = postBounded(send, entry.request, [...EXTRACTED_REQUEST_ARRAYS]);
      send({ type: "build", id: entry.id, request: head });
    } else {
      send({ type: "build", id: entry.id, request: entry.request });
    }
  });
}

/** Spawns the reused worker and wires its replies to the queue. */
function attachWorker(): ActiveWorker {
  const file = seams.file === undefined ? workerFile() : seams.file;
  if (!file) throw new Error("graph_worker_unavailable");
  const options = { resourceLimits: { maxOldGenerationSizeMb: GRAPH_WORKER_HEAP_MB } };
  const spawn = seams.spawn ?? ((f: string, o: typeof options) => new Worker(f, o) as unknown as GraphWorkerHandle);
  const handle = spawn(file, options);
  const active: ActiveWorker = { handle };
  handle.on("message", (message: GraphWorkerReply) => {
    // The last-seen write's outcome comes AFTER `done`, when the build is no longer the worker's current one.
    if (message.type === "lastSeenReport") {
      const target = lastSeenTargets.get(message.id);
      lastSeenTargets.delete(message.id);
      target?.(message.report);
      return;
    }
    const entry = active.current;
    if (!entry || pool.worker !== active) return;
    if (entry.forward && isTransferPart(message)) { forwardToEntry(entry, message); return; } // a slice of a view graph: on to the webview
    if (entry.parts.accept(message)) return; // a slice of the result: kept until `done` completes it
    if (message.type === "unchanged" && message.id === entry.id) {
      entry.settle(() => entry.resolve({ unchanged: true, version: message.version } satisfies ViewBuildAnswer));
    } else if (message.type === "miss" && message.id === entry.id) {
      entry.settle(() => entry.resolve({ miss: message.reason } satisfies LastSeenAnswer));
    } else if (message.type === "done" && message.id === entry.id && entry.forward) {
      const answer = message.result && message.summary ? ({ unchanged: false, head: message.result as KnowledgeGraph, summary: message.summary } satisfies ViewBuildAnswer) : null;
      // The worker writes the last-seen file after this `done`: its report comes later, for this id.
      if (entry.onLastSeen && message.summary && entry.request.kind === "stored" && entry.request.lastSeen) lastSeenTargets.set(entry.id, entry.onLastSeen);
      const answerNow = (): void => entry.settle(() => entry.resolve(answer));
      // The head is answered only once every part has been taken by the webview (a part that failed already ended the build).
      if (entry.posting.size === 0) answerNow(); else void Promise.all([...entry.posting]).then(answerNow);
    } else if (message.type === "done" && message.id === entry.id) {
      // `assemble`: the host-thread cost of putting the bounded parts back together.
      entry.settle(() => entry.resolve((entry.trace ?? UNTIMED).phase("assemble", () => assembleBounded(message.result, entry.parts, [...resultArraysOf(entry.request)]))));
    } else if (message.type === "error" && message.id === entry.id) {
      entry.settle(() => entry.reject(Object.assign(new Error(message.error), message.code ? { code: message.code } : {})));
    } else {
      return; // a reply for a build nobody waits for: ignored
    }
    active.current = undefined;
    drain();
  });
  handle.on("error", (error: unknown) => {
    if (pool.worker !== active) return;
    pool.worker = undefined; // a crashed worker is not reused; the next build respawns
    lastSeenTargets.clear(); // a report the dead worker never sent will not come
    const entry = active.current;
    active.current = undefined;
    if (entry) entry.settle(() => entry.reject(error instanceof Error ? error : new Error(String(error))));
    drain();
  });
  handle.on("exit", (code: number) => {
    if (pool.worker !== active) return;
    pool.worker = undefined;
    lastSeenTargets.clear();
    const entry = active.current;
    active.current = undefined;
    if (entry) entry.settle(() => entry.reject(new Error(`graph_worker_exit:${code}`)));
    drain();
  });
  pool.worker = active;
  return active;
}

/** Ends the worker running `entry` (a synchronous build no flag can reach) and rejects it; the next build respawns. */
function endInFlight(entry: QueueEntry, error: Error): void {
  const w = pool.worker;
  if (!w || w.current !== entry) return;
  pool.worker = undefined;
  w.current = undefined;
  void w.handle.terminate();
  entry.settle(() => entry.reject(error));
  drain();
}

/** Runs the queued builds one at a time on the (single reused) worker. */
function drain(): void {
  const entry = pool.queue[0];
  if (!entry || entry.settled) return;
  if (entry.signal?.aborted) {
    pool.queue.shift();
    entry.settle(() => entry.reject(aborted()));
    drain();
    return;
  }
  let active = pool.worker;
  if (!active) {
    try { active = attachWorker(); } catch (error) {
      pool.queue.shift();
      entry.settle(() => entry.reject(error));
      return;
    }
  }
  if (active.current) return; // a build is in flight: the head waits behind it, in arrival order
  active.current = entry;
  pool.queue.shift();
  sendRequest(active, entry);
  entry.timer = setTimeout(() => endInFlight(entry, codedError(GRAPH_BUILD_TIMEOUT)), GRAPH_BUILD_MS);
}

/**
 * ONE graph build, in the reused worker when the bundle has one (else in this thread). An aborted
 * signal rejects with {@link GRAPH_BUILD_ABORTED}; a worker crash rejects the build in flight and
 * respawns for the next. The in-thread fallback runs the SAME build through the host's open store.
 */
export async function buildOffThread<R extends GraphBuildRequest>(
  request: R,
  signal?: AbortSignal,
  timer?: LoadTimer,
): Promise<(R extends { kind: "extracted" } ? CodeGraphFindings : KnowledgeGraph | null)> {
  const file = seams.file === undefined ? workerFile() : seams.file;
  if (!file) {
    // No worker (a test, a dev run before the bundle exists): the same build, in this thread.
    if (signal?.aborted) throw aborted();
    return (await runGraphBuild(request, hostFolderStores)) as never;
  }
  return enqueue(request, signal, timer) as never;
}

/** Queues `request` for the one worker; resolves what the worker answers (a graph, or with `forward` a {@link ViewBuildAnswer}). */
function enqueue(
  request: GraphBuildRequest, signal: AbortSignal | undefined, timer: LoadTimer | undefined, forward?: PartSink, onLastSeen?: (report: LastSeenWriteReport) => void,
): Promise<unknown> {
  return new Promise<unknown>((resolve, reject) => {
    const entry: QueueEntry = {
      id: nextId++, request, signal, ...(timer ? { trace: timer } : {}), ...(forward ? { forward } : {}), ...(onLastSeen ? { onLastSeen } : {}),
      parts: new PartsReceiver(), posting: new Set(), settled: false,
      resolve: (r) => { resolve(r); }, reject: (e) => { reject(e); },
      settle(finish) {
        if (this.settled) return;
        this.settled = true;
        clearTimeout(this.timer);
        signal?.removeEventListener("abort", this.onAbort);
        finish();
      },
      onAbort: () => {
        if (entry.settled) return;
        const at = pool.queue.indexOf(entry);
        if (at >= 0) { pool.queue.splice(at, 1); entry.settle(() => entry.reject(aborted())); drain(); return; } // queued: dropped
        endInFlight(entry, aborted()); // in flight: the worker ends; the next build respawns
      },
    };
    signal?.addEventListener("abort", entry.onAbort, { once: true });
    pool.queue.push(entry);
    drain();
  });
}

/** What a view load asks beyond a plain stored graph. */
export interface ViewLoadArgs {
  folderPath: string; rootId: string;
  partitions?: import("@seanhogg/builderforce-memory/knowledge").PartitionRegistry;
  nearDuplicates?: import("@seanhogg/builderforce-memory/knowledge").SimilarPair[];
  focus?: string[]; maxNodes?: number;
  /** The version the view holds: a build that comes to it answers `unchanged`. */
  knownVersion?: string;
  /** A FULL load: the worker writes the last-seen file (as a delta) itself. */
  lastSeen?: NonNullable<StoredGraphRequest["lastSeen"]>;
  /** Told how that write ended. The worker writes AFTER it answered, so this may be called after the load's promise resolved. */
  onLastSeen?: (report: LastSeenWriteReport) => void;
}

/** Tells the graph worker (when one runs) to forget its last-seen delta states under `storageDir`: the host just removed the files (sign-out). */
export function forgetLastSeenInWorker(storageDir: string): void {
  pool.worker?.handle.postMessage({ type: "clearLastSeen", storageDir } satisfies GraphWorkerMessage);
}

/**
 * The knowledge VIEW's load, as the worker's answer: `unchanged` (the view holds this version), or the graph's HEAD with its
 * arrays already handed to `forward` as the worker's bounded parts — the host never assembles, concatenates or parses the
 * payload. Null: no knowledge file for the folder. With no worker bundle the same build runs in this thread and its arrays
 * go to `forward` through the same bounded split.
 */
export async function viewGraphOffThread(args: ViewLoadArgs, forward: PartSink, signal?: AbortSignal, timer?: LoadTimer): Promise<ViewBuildAnswer | null> {
  const { folderPath, rootId, partitions, nearDuplicates, focus, maxNodes, knownVersion, lastSeen } = args;
  const request: StoredGraphRequest = {
    kind: "stored", folderPath, rootId, view: true,
    ...(partitions ? { partitions } : {}),
    ...(nearDuplicates ? { nearDuplicates } : {}),
    ...(focus ? { focus } : {}),
    ...(maxNodes ? { maxNodes } : {}),
    // Always present, so the worker answers through the view build (an absent version is "the view holds nothing").
    knownVersion: knownVersion ?? "",
    ...(lastSeen ? { lastSeen } : {}),
  };
  const file = seams.file === undefined ? workerFile() : seams.file;
  if (!file) {
    if (signal?.aborted) throw aborted();
    const built = await runViewBuild(request, hostFolderStores);
    if (!built) return null;
    if ("unchanged" in built) return { unchanged: true, version: built.version };
    // The fallback writes inline (no worker to defer to): its outcome is told now.
    if (built.summary.lastSeen) args.onLastSeen?.(built.summary.lastSeen);
    return { unchanged: false, head: await postAwaiting(forward, built.graph, [...GRAPH_RESULT_ARRAYS]), summary: built.summary };
  }
  return (await enqueue(request, signal, timer, forward, args.onLastSeen)) as ViewBuildAnswer | null;
}


/**
 * The last-seen file's read, off the thread: the worker reads the file (and its delta log) and the remembered graph's arrays go
 * to `forward` as bounded parts — the host never parses the file. `miss` carries why nothing was remembered. With no worker
 * bundle the same read runs in this thread and its arrays go through the same bounded split.
 */
export async function lastSeenOffThread(args: { storageDir: string; key: string }, forward: PartSink, signal?: AbortSignal, timer?: LoadTimer): Promise<LastSeenAnswer> {
  const request: LastSeenReadRequest = { kind: "lastSeenRead", storageDir: args.storageDir, key: args.key };
  const file = seams.file === undefined ? workerFile() : seams.file;
  if (!file) {
    if (signal?.aborted) throw aborted();
    const seen = await runLastSeenRead(request);
    if ("miss" in seen) return seen;
    return { head: await postAwaiting(forward, seen.graph, [...GRAPH_RESULT_ARRAYS]), summary: seen.summary };
  }
  const answer = (await enqueue(request, signal, timer, forward)) as { unchanged: false; head: KnowledgeGraph; summary: ViewGraphSummary } | { miss: string } | null;
  if (!answer) return { miss: "the graph worker answered nothing" };
  return "miss" in answer ? answer : { head: answer.head, summary: answer.summary };
}

/** The stored graph, off the thread: the knowledge view's `loadGraph`, a run delta's side, a pack's cards. */
export function storedGraphOffThread(
  args: {
    folderPath: string; rootId: string;
    partitions?: import("@seanhogg/builderforce-memory/knowledge").PartitionRegistry;
    nearDuplicates?: import("@seanhogg/builderforce-memory/knowledge").SimilarPair[];
    focus?: string[]; maxNodes?: number;
    hashOverrides?: ReadonlyMap<string, string | null>;
    /** For the knowledge view: bounded in the build (`graphBudget.ts`). */
    view?: boolean;
  },
  _store?: unknown,
  signal?: AbortSignal,
  timer?: LoadTimer,
): Promise<KnowledgeGraph | null> {
  const { folderPath, rootId, partitions, nearDuplicates, focus, maxNodes, hashOverrides, view } = args;
  const request: StoredGraphRequest = {
    kind: "stored", folderPath, rootId,
    ...(view ? { view: true } : {}),
    ...(partitions ? { partitions } : {}),
    ...(nearDuplicates ? { nearDuplicates } : {}),
    ...(focus ? { focus } : {}),
    ...(maxNodes ? { maxNodes } : {}),
    ...(hashOverrides ? { hashOverrides: new Map(hashOverrides) } : {}),
  };
  return buildOffThread(request, signal, timer) as Promise<KnowledgeGraph | null>;
}
