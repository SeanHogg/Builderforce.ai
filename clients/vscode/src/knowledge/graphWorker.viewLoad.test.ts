/**
 * graphWorker.viewLoad.test.ts — AE-G077 Phase 4: a view load is answered by the worker's version, and a graph that did change
 * reaches the webview as the worker's own parts: the host forwards them as they arrive and holds none.
 */
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("./folderKnowledge", () => ({ beforeKnowledgeShutdown: () => () => undefined, folderKnowledge: () => { throw new Error("no in-thread build here"); } }));

import type { KnowledgeGraph } from "@seanhogg/builderforce-memory/knowledge";
import { PartsReceiver, assembleBounded, isTransferPart, postBounded, type TransferPart } from "../workers/boundedTransfer";
import { GRAPH_RESULT_ARRAYS, graphVersionOf, type GraphWorkerMessage, type GraphWorkerReply, type ViewGraphSummary } from "./graphBuildProtocol";
import { useGraphWorkerSeams, viewGraphOffThread, type GraphWorkerHandle } from "./graphWorker";

class FakeWorker implements GraphWorkerHandle {
  readonly sent: GraphWorkerMessage[] = [];
  private readonly listeners: Array<(value: unknown) => void> = [];
  postMessage(message: unknown): void { this.sent.push(message as GraphWorkerMessage); }
  on(event: "message" | "error" | "exit", listener: (value: any) => void): unknown { if (event === "message") this.listeners.push(listener); return this; }
  terminate(): Promise<number> { return Promise.resolve(1); }
  reply(reply: GraphWorkerReply): void { for (const l of this.listeners) l(reply); }
  request(): Extract<GraphWorkerMessage, { type: "build" }> { return this.sent.find((m): m is Extract<GraphWorkerMessage, { type: "build" }> => m.type === "build")!; }
}

const graph = (n: number): KnowledgeGraph => ({
  scope: { rootId: "root", packs: [], digest: `d${n}` },
  nodes: Array.from({ length: n }, (_, i) => ({ ref: `src:root::f${i}.ts`, kind: "file", pack: "code" })),
  edges: Array.from({ length: n }, (_, i) => ({ from: `src:root::f${i}.ts`, to: `src:root::f${(i + 1) % n}.ts`, kind: "references" })),
  findings: [],
  stats: { sources: n, nodes: n, edges: n, stale: 0, truncated: false },
} as unknown as KnowledgeGraph);

const summaryOf = (g: KnowledgeGraph): ViewGraphSummary => ({
  version: graphVersionOf(g), digest: g.scope.digest, nodes: g.stats.nodes, edges: g.stats.edges, sources: g.stats.sources, truncated: false,
  counts: { files: g.stats.nodes, docs: 0, edges: g.stats.edges },
});

let restore: (() => void) | undefined;
afterEach(() => { restore?.(); restore = undefined; });

describe("viewGraphOffThread (AE-G077)", () => {
  it("regression: a reopen with the current version gets 'unchanged' — the request names the version, no part is forwarded", async () => {
    const worker = new FakeWorker();
    restore = useGraphWorkerSeams({ file: "fake-worker.js", spawn: () => worker });
    const forwarded: TransferPart[] = [];
    const answer = viewGraphOffThread({ folderPath: "/ws", rootId: "root", knownVersion: "v-current" }, (p) => { forwarded.push(p); });
    await new Promise<void>((resolve) => setImmediate(resolve));

    const { request, id } = worker.request();
    expect(request).toMatchObject({ kind: "stored", view: true, knownVersion: "v-current" });
    worker.reply({ type: "unchanged", id, version: "v-current" });

    expect(await answer).toEqual({ unchanged: true, version: "v-current" });
    expect(forwarded).toEqual([]);
  });

  it("a load that moved is forwarded part by part as it arrives; the host answers the head only", async () => {
    const worker = new FakeWorker();
    restore = useGraphWorkerSeams({ file: "fake-worker.js", spawn: () => worker });
    const forwarded: TransferPart[] = [];
    const answer = viewGraphOffThread({ folderPath: "/ws", rootId: "root" }, (p) => { forwarded.push(p); });
    await new Promise<void>((resolve) => setImmediate(resolve));

    const built = graph(40);
    const parts: TransferPart[] = [];
    const head = postBounded((p) => parts.push(p), built, GRAPH_RESULT_ARRAYS, { partBytes: 2_000 });
    expect(parts.length).toBeGreaterThan(1);
    const { id, request } = worker.request();
    // Even a caller with no known version is asked through the view build (the worker answers with a version and a summary).
    expect(request).toMatchObject({ kind: "stored", view: true, knownVersion: "" });
    for (const p of parts) worker.reply(p);
    worker.reply({ type: "done", id, result: head, summary: summaryOf(built) });

    const result = await answer;
    expect(result).toMatchObject({ unchanged: false, summary: { version: graphVersionOf(built) } });
    if (!result || result.unchanged) throw new Error("expected a graph");
    expect(result.head.nodes).toEqual([]);
    expect(result.head.edges).toEqual([]);
    // What reached the sink is exactly the worker's parts, and the webview's receiver puts the graph back.
    expect(forwarded).toEqual(parts);
    const receiver = new PartsReceiver();
    for (const p of forwarded) if (isTransferPart(p)) receiver.accept(p);
    expect(assembleBounded(result.head, receiver, [...GRAPH_RESULT_ARRAYS])).toEqual(built);
  });

  it("a folder with no knowledge answers null", async () => {
    const worker = new FakeWorker();
    restore = useGraphWorkerSeams({ file: "fake-worker.js", spawn: () => worker });
    const answer = viewGraphOffThread({ folderPath: "/ws", rootId: "root" }, () => undefined);
    await new Promise<void>((resolve) => setImmediate(resolve));
    worker.reply({ type: "done", id: worker.request().id, result: null });
    expect(await answer).toBeNull();
  });
});

describe("graphVersionOf", () => {
  it("moves with the digest and the counts, and is equal for an equal picture", () => {
    expect(graphVersionOf(graph(3))).toBe(graphVersionOf(graph(3)));
    expect(graphVersionOf(graph(3))).not.toBe(graphVersionOf(graph(4)));
  });
});
