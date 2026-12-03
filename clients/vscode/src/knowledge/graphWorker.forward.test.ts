/**
 * graphWorker.forward.test.ts — AE-G077 Phase 4: forwarding backpressure and the last-seen report. A part the webview does not take
 * ends the build (it is rejected, never dropped); `done` waits for the posts in flight; the worker's last-seen write is reported AFTER
 * `done` as its own message; a sign-out reaches the worker.
 */
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("./folderKnowledge", () => ({ beforeKnowledgeShutdown: () => () => undefined, folderKnowledge: () => { throw new Error("no in-thread build here"); } }));

import type { KnowledgeGraph } from "@seanhogg/builderforce-memory/knowledge";
import { postBounded, type TransferPart } from "../workers/boundedTransfer";
import { GRAPH_RESULT_ARRAYS, graphVersionOf, type GraphWorkerMessage, type GraphWorkerReply, type ViewGraphSummary } from "./graphBuildProtocol";
import { forgetLastSeenInWorker, useGraphWorkerSeams, viewGraphOffThread, type GraphWorkerHandle } from "./graphWorker";

class FakeWorker implements GraphWorkerHandle {
  readonly sent: GraphWorkerMessage[] = [];
  terminated = false;
  private readonly listeners: Array<(value: unknown) => void> = [];
  postMessage(message: unknown): void { this.sent.push(message as GraphWorkerMessage); }
  on(event: "message" | "error" | "exit", listener: (value: any) => void): unknown { if (event === "message") this.listeners.push(listener); return this; }
  terminate(): Promise<number> { this.terminated = true; return Promise.resolve(1); }
  reply(reply: GraphWorkerReply): void { for (const l of this.listeners) l(reply); }
  request(): Extract<GraphWorkerMessage, { type: "build" }> { return this.sent.find((m): m is Extract<GraphWorkerMessage, { type: "build" }> => m.type === "build")!; }
}

const graph = (n: number): KnowledgeGraph => ({
  scope: { rootId: "root", packs: [], digest: `d${n}` },
  nodes: Array.from({ length: n }, (_, i) => ({ ref: `src:root::f${i}.ts`, kind: "file", pack: "code" })),
  edges: [], findings: [],
  stats: { sources: n, nodes: n, edges: 0, stale: 0, truncated: false },
} as unknown as KnowledgeGraph);

const summaryOf = (g: KnowledgeGraph): ViewGraphSummary => ({
  version: graphVersionOf(g), digest: g.scope.digest, nodes: g.stats.nodes, edges: g.stats.edges, sources: g.stats.sources, truncated: false,
  counts: { files: g.stats.nodes, docs: 0, edges: g.stats.edges },
});

const tick = (): Promise<void> => new Promise((resolve) => setImmediate(resolve));

let restore: (() => void) | undefined;
afterEach(() => { restore?.(); restore = undefined; });

function started(sink: (p: TransferPart) => unknown, extra: Partial<Parameters<typeof viewGraphOffThread>[0]> = {}) {
  const worker = new FakeWorker();
  restore = useGraphWorkerSeams({ file: "fake-worker.js", spawn: () => worker });
  const answer = viewGraphOffThread({ folderPath: "/ws", rootId: "root", ...extra }, sink as never);
  const built = graph(30);
  const parts: TransferPart[] = [];
  const head = postBounded((p) => parts.push(p), built, GRAPH_RESULT_ARRAYS, { partBytes: 1_200 });
  return { worker, answer, built, parts, head };
}

describe("forwarding backpressure (AE-G077)", () => {
  it("regression: a sink that throws rejects the build and ends the worker, instead of the part being dropped", async () => {
    const { worker, answer, parts } = started(() => { throw new Error("webview disposed"); });
    const settled = answer.then(() => "ok", (e: Error) => e.message);
    await tick();
    worker.reply(parts[0]!);
    expect(await settled).toBe("webview disposed");
    expect(worker.terminated).toBe(true);
  });

  it("regression: a post the webview refuses (false) fails the load; one that resolves true does not", async () => {
    const refused = started(() => Promise.resolve(false));
    const outcome = refused.answer.then(() => "ok", (e: Error) => e.message);
    await tick();
    refused.worker.reply(refused.parts[0]!);
    expect(await outcome).toMatch(/graph_part_not_delivered/);
    restore?.();

    const taken = started(() => Promise.resolve(true));
    await tick();
    const { id } = taken.worker.request();
    for (const p of taken.parts) taken.worker.reply(p);
    taken.worker.reply({ type: "done", id, result: taken.head, summary: summaryOf(taken.built) });
    expect(await taken.answer).toMatchObject({ unchanged: false });
  });

  it("the head is answered only after every part post has completed", async () => {
    const releases: Array<() => void> = [];
    const { worker, answer, parts, head, built } = started(() => new Promise<boolean>((resolve) => { releases.push(() => resolve(true)); }));
    let answered = false;
    void answer.then(() => { answered = true; });
    await tick();
    const { id } = worker.request();
    for (const p of parts) worker.reply(p);
    worker.reply({ type: "done", id, result: head, summary: summaryOf(built) });
    await tick();
    expect(answered).toBe(false); // the posts are still in flight
    for (const release of releases) release();
    expect(await answer).toMatchObject({ unchanged: false });
  });
});

describe("the last-seen report (AE-G077)", () => {
  it("regression: the worker's last-seen outcome arrives AFTER the load answered, for that build's id", async () => {
    const reports: unknown[] = [];
    const { worker, answer, parts, head, built } = started(() => undefined, {
      lastSeen: { storageDir: "/s", key: "k", scopes: [] }, onLastSeen: (r) => reports.push(r),
    });
    await tick();
    const { id } = worker.request();
    for (const p of parts) worker.reply(p);
    worker.reply({ type: "done", id, result: head, summary: summaryOf(built) });
    await answer;
    expect(reports).toEqual([]); // nothing yet: the write is still running in the worker
    worker.reply({ type: "lastSeenReport", id, report: { outcome: "written", bytes: 10, ms: 5, mode: "full" } });
    expect(reports).toEqual([{ outcome: "written", bytes: 10, ms: 5, mode: "full" }]);
  });
});

describe("clearing the last-seen files", () => {
  it("regression: the host tells a running graph worker to forget its delta states (it has its own copy of them)", async () => {
    const { worker } = started(() => undefined);
    await tick();
    forgetLastSeenInWorker("/storage");
    expect(worker.sent).toContainEqual({ type: "clearLastSeen", storageDir: "/storage" });
  });

  it("is a no-op when no worker was started", () => {
    restore = useGraphWorkerSeams({ file: "fake-worker.js", spawn: () => new FakeWorker() });
    expect(() => forgetLastSeenInWorker("/storage")).not.toThrow();
  });
});
