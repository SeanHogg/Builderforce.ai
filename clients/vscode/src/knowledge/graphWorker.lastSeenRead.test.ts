/**
 * graphWorker.lastSeenRead.test.ts — AE-G077 Phase 4: the last-seen READ runs in the graph worker. The host asks by file location,
 * forwards the remembered graph's parts as they arrive and never opens or parses the file itself.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("./folderKnowledge", () => ({ beforeKnowledgeShutdown: () => () => undefined, folderKnowledge: () => { throw new Error("no in-thread build here"); } }));

import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { KnowledgeGraph } from "@seanhogg/builderforce-memory/knowledge";
import { PartsReceiver, assembleBounded, postBounded, type TransferPart } from "../workers/boundedTransfer";
import { GRAPH_RESULT_ARRAYS, type GraphWorkerMessage, type GraphWorkerReply, type ViewGraphSummary } from "./graphBuildProtocol";
import { runLastSeenRead } from "./graphBuildJob";
import { lastSeenOffThread, useGraphWorkerSeams, type GraphWorkerHandle } from "./graphWorker";
import { writeLastSeen } from "./knowledgeLastSeen";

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
  scope: { rootId: "r", packs: ["code"], digest: `d${n}` },
  nodes: Array.from({ length: n }, (_, i) => ({ ref: `src:r::f${i}.ts`, kind: "file", pack: "code" })),
  edges: [], findings: [],
  stats: { sources: n, nodes: n, edges: 0, stale: 0, truncated: false },
} as unknown as KnowledgeGraph);

let restore: (() => void) | undefined;
let dir = "";
beforeEach(async () => { dir = await mkdtemp(join(tmpdir(), "bf-seen-read-")); });
afterEach(async () => { restore?.(); restore = undefined; await rm(dir, { recursive: true, force: true }); });

describe("the last-seen read in the worker (AE-G077)", () => {
  it("regression: the host asks by location, forwards the worker's parts and parses no file", async () => {
    const worker = new FakeWorker();
    restore = useGraphWorkerSeams({ file: "fake-worker.js", spawn: () => worker });
    const forwarded: TransferPart[] = [];
    const answer = lastSeenOffThread({ storageDir: "/g", key: "k" }, (p) => { forwarded.push(p); });
    await new Promise<void>((resolve) => setImmediate(resolve));

    const { request, id } = worker.request();
    expect(request).toEqual({ kind: "lastSeenRead", storageDir: "/g", key: "k" });
    const built = graph(30);
    const parts: TransferPart[] = [];
    const head = postBounded((p) => parts.push(p), built, GRAPH_RESULT_ARRAYS, { partBytes: 600 });
    expect(parts.length).toBeGreaterThan(1);
    for (const p of parts) worker.reply(p);
    const summary: ViewGraphSummary = { version: "v", digest: "d30", nodes: 30, edges: 0, sources: 30, truncated: false, counts: { files: 30, docs: 0, edges: 0 }, seen: { scopes: [], rootId: "r" } };
    worker.reply({ type: "done", id, result: head, summary });

    const seen = await answer;
    if ("miss" in seen) throw new Error("expected a remembered graph");
    expect(seen.summary.seen).toEqual({ scopes: [], rootId: "r" });
    expect(seen.head.nodes).toEqual([]); // the host holds the head only
    expect(forwarded).toEqual(parts);
    const receiver = new PartsReceiver();
    for (const p of forwarded) receiver.accept(p);
    expect(assembleBounded(seen.head, receiver, [...GRAPH_RESULT_ARRAYS])).toEqual(built);
  });

  it("a worker that remembers nothing answers a miss with its reason", async () => {
    const worker = new FakeWorker();
    restore = useGraphWorkerSeams({ file: "fake-worker.js", spawn: () => worker });
    const answer = lastSeenOffThread({ storageDir: "/g", key: "k" }, () => undefined);
    await new Promise<void>((resolve) => setImmediate(resolve));
    worker.reply({ type: "miss", id: worker.request().id, reason: "absent: nothing was written" });
    expect(await answer).toEqual({ miss: "absent: nothing was written" });
  });
});

describe("runLastSeenRead", () => {
  it("reads a base with its delta log as the whole record, with the summary the host needs", async () => {
    await writeLastSeen(dir, "k", { scopes: [{ rootId: "r", title: "r", packs: ["code"] }], rootId: "r", graph: graph(5) });
    await writeLastSeen(dir, "k", { scopes: [{ rootId: "r", title: "r", packs: ["code"] }], rootId: "r", graph: graph(6) });
    const read = await runLastSeenRead({ kind: "lastSeenRead", storageDir: dir, key: "k" });
    if ("miss" in read) throw new Error("expected a record");
    expect(read.graph).toEqual(graph(6));
    expect(read.summary).toMatchObject({ digest: "d6", nodes: 6, seen: { rootId: "r" }, counts: { files: 6 } });
  });

  it("nothing written says why", async () => {
    const read = await runLastSeenRead({ kind: "lastSeenRead", storageDir: dir, key: "none" });
    expect(read).toEqual({ miss: expect.stringMatching(/^absent/) });
  });
});
