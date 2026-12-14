import { expect, it, vi } from "vitest";
import { buildSeedGraph, extractFromSymbols } from "@builderforce/agent-tools/knowledge-index";
import { assembleBounded, PartsReceiver, postBounded } from "../workers/boundedTransfer";
import { EXTRACTED_REQUEST_ARRAYS, GRAPH_RESULT_ARRAYS, type GraphWorkerMessage, type GraphWorkerReply } from "./graphBuildProtocol";
import { runGraphBuild } from "./graphBuildJob";
import { buildOffThread, useGraphWorkerSeams } from "./graphWorker";

vi.mock("./folderKnowledge", () => ({ beforeKnowledgeShutdown: () => () => undefined, folderKnowledge: () => { throw Error("unexpected host store read"); } }));

it("sends source extracts as parts and builds the same path-specific seed graph inside the worker", async () => {
  const paths = ["src/a.ts", "src/b.ts"];
  const request = { kind: "seed" as const, rootId: "workspace", extracted: extractFromSymbols("workspace", paths.map(path => ({ path, symbols: [] }))) };
  const parts = new PartsReceiver();
  let reply!: (message: GraphWorkerReply) => void;
  let headCount: number | undefined;
  let receivedCount = 0;
  const store = vi.fn(() => { throw Error("seed read a store"); });
  const restore = useGraphWorkerSeams({ file: "worker", spawn: () => ({
    on(event, listen) { if (event === "message") reply = listen; },
    terminate: async () => 0,
    postMessage(value) {
      const message = value as GraphWorkerMessage;
      if (message.type === "part") {
        parts.accept(message);
        receivedCount += message.items.length;
      }
      if (message.type !== "build" || message.request.kind !== "seed") return;
      headCount = message.request.extracted.length;
      const rebuilt = assembleBounded(message.request, parts, EXTRACTED_REQUEST_ARRAYS);
      void runGraphBuild(rebuilt, store).then(graph => reply({
        type: "done", id: message.id, result: postBounded(reply, graph, GRAPH_RESULT_ARRAYS),
      }), error => reply({ type: "error", id: message.id, error: String(error) }));
    },
  }) });
  try {
    expect(await buildOffThread(request)).toEqual(buildSeedGraph(request));
    expect(store).not.toHaveBeenCalled();
    expect(headCount).toBe(0);
    expect(receivedCount).toBe(paths.length);
  } finally {
    restore();
  }
});
