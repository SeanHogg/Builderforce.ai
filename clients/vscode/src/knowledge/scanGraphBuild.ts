import type { KnowledgeGraph } from "@seanhogg/builderforce-memory/knowledge";
import type { storedGraphOffThread } from "./graphWorker";

type Build = typeof storedGraphOffThread;

/** One explicit scan indexes a full graph, then reports findings from that same review.
 * A changed partition registry or newly computed duplicate pairs needs its own graph. */
export function scanGraphBuild(build: Build = async (...args) => (await import("./graphWorker")).storedGraphOffThread(...args)): Build {
  let indexed: { key: string; graph: KnowledgeGraph } | undefined;
  return async (request, store, signal, timer) => {
    signal?.throwIfAborted();
    if (request.view || request.focus?.length || request.maxNodes !== undefined || request.hashOverrides || request.nearDuplicates?.length) {
      return build(request, store, signal, timer);
    }
    const key = JSON.stringify([request.folderPath, request.rootId, request.partitions ?? null]);
    if (indexed?.key === key) return indexed.graph;
    const graph = await build(request, store, signal, timer);
    if (graph) indexed = { key, graph };
    return graph;
  };
}
