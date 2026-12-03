/**
 * The knowledge GRAPH worker (a `worker_threads` entry, bundled to `out/knowledgeGraphWorker.js`, `esbuild.mjs`): every graph
 * build of the VSIX runs here — the canonical digest and its SHA-256, the layer placement, PageRank, communities and findings
 * are seconds of synchronous work that once held the extension host's thread (`UNRESPONSIVE extension host` profiles). ONE
 * long-lived worker, one request at a time (`graphWorker.ts` queues them). Never imports `vscode`.
 *
 *   - a `stored` build reads the folder's knowledge file through the worker's OWN read-only connection
 *     (`nodeKnowledgeReader`), opened once per folder and kept: its store reloads when the writer's generation moves;
 *   - an `extracted` request's array arrives in bounded parts before its `build` message;
 *   - the result goes back in bounded parts (`workers/boundedTransfer.ts`); one past the budget is refused with
 *     `graph_result_over_budget` — a `postMessage` clone's serializer buffer lives outside the heap limit, and in Electron its
 *     failed growth ends the whole extension host.
 */

import { parentPort } from "node:worker_threads";
import { knowledgeDbPath, nodeKnowledgeReader, type NodeKnowledgeReader } from "@builderforce/agent-tools/node-knowledge-store";
import { assembleBounded, isOverBudget, PartsReceiver, postBounded, RESULT_OVER_BUDGET } from "../workers/boundedTransfer";
import { isViewLoad, runGraphBuild, runLastSeenRead, runViewBuild, type FolderStores } from "./graphBuildJob";
import { fileSignature } from "./fileSignature";
import { ViewGraphCache } from "./graphViewCache";
import { replyViewBuilt } from "./graphViewReply";
import { forgetLastSeenStates } from "./knowledgeLastSeen";
import { messageOf } from "../shared/messageOf";
import {
  EXTRACTED_REQUEST_ARRAYS, GRAPH_RESULT_OVER_BUDGET, GRAPH_STORE_UNAVAILABLE, resultArraysOf,
  type GraphBuildRequest, type GraphWorkerMessage, type GraphWorkerReply,
} from "./graphBuildProtocol";

const port = parentPort;
if (!port) throw new Error("knowledgeGraphWorker must run in a worker thread");

const send = (reply: GraphWorkerReply): void => port.postMessage(reply);

/** The folder readers this worker opened (kept for its life; the process exit closes them). */
const readers = new Map<string, NodeKnowledgeReader>();

/** The view graphs this worker built, the last few (`graphViewCache.ts`). */
const viewCache = new ViewGraphCache();

/** The reader plus what the file looks like now (the sizes and times of the database and its WAL), the cache's staleness check. */
const withSignature = (folderPath: string, reader: NodeKnowledgeReader): ReturnType<FolderStores> => ({
  store: reader.store, manifest: reader.manifest, releaseExtracted: () => reader.releaseExtracted(),
  signature: () => fileSignature(knowledgeDbPath(folderPath)),
});

const stores: FolderStores = (folderPath) => {
  const held = readers.get(folderPath);
  if (held) return withSignature(folderPath, held);
  let opened: NodeKnowledgeReader | undefined;
  try {
    opened = nodeKnowledgeReader(folderPath);
  } catch (error) {
    throw Object.assign(new Error(`${GRAPH_STORE_UNAVAILABLE}: ${messageOf(error)}`), { code: GRAPH_STORE_UNAVAILABLE });
  }
  // No file yet is not kept: the folder's first review creates it.
  if (opened) readers.set(folderPath, opened);
  return opened ? withSignature(folderPath, opened) : undefined;
};

const parts = new PartsReceiver();

async function build(id: number, head: GraphBuildRequest): Promise<void> {
  const request = head.kind === "extracted" ? assembleBounded(head, parts, EXTRACTED_REQUEST_ARRAYS) : head;
  parts.clear();
  try {
    if (request.kind === "lastSeenRead") {
      // The last-seen file is read HERE; the graph in it crosses as bounded parts, so the host never parses the file.
      const seen = await runLastSeenRead(request);
      if ("miss" in seen) return send({ type: "miss", id, reason: seen.miss });
      return send({ type: "done", id, result: postBounded(send, seen.graph, resultArraysOf("stored")), summary: seen.summary });
    }
    // A view load that asks for the version answer or the last-seen write: `unchanged` sends nothing; else the parts, then `done`
    // with its summary, and only then the last-seen write (its own `lastSeenReport`, `graphViewReply.ts`). The worker keeps the last
    // few built view graphs (`graphViewCache.ts`): a reopen of an unchanged file is answered with no build at all.
    const viewed = isViewLoad(request) ? await runViewBuild(request, stores, { cache: viewCache, deferLastSeen: true }) : undefined;
    if (viewed && "unchanged" in viewed) return send({ type: "unchanged", id, version: viewed.version });
    const result = viewed === undefined ? await runGraphBuild(request, stores) : viewed?.graph ?? null;
    if (result === null) return send({ type: "done", id, result: null });
    try {
      if (viewed) {
        // Not awaited: the write runs after `done` and must not hold the next build (it never rejects, so nothing is lost).
        void replyViewBuilt(send, id, viewed, resultArraysOf(request.kind));
        return;
      }
      send({ type: "done", id, result: postBounded(send, result, resultArraysOf(request.kind)) });
    } catch (error) {
      if (!isOverBudget(error)) throw error;
      send({ type: "error", id, error: `${GRAPH_RESULT_OVER_BUDGET}: ${error.message.replace(`${RESULT_OVER_BUDGET}: `, "")}`, code: GRAPH_RESULT_OVER_BUDGET });
    }
  } catch (error) {
    const code = (error as { code?: unknown } | null)?.code;
    send({ type: "error", id, error: messageOf(error), ...(typeof code === "string" ? { code } : {}) });
  }
}

// One build at a time, in arrival order (the host sends the next only after this one answered; the chain keeps it so anyway).
let chain: Promise<void> = Promise.resolve();
port.on("message", (message: GraphWorkerMessage) => {
  if (parts.accept(message)) return;
  if (message.type === "build") chain = chain.then(() => build(message.id, message.request));
  // The host signed out and removed the last-seen files: after the build in flight, this worker forgets its delta reference states.
  else if (message.type === "clearLastSeen") chain = chain.then(() => forgetLastSeenStates(message.storageDir));
});
