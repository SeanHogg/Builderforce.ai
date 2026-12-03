/**
 * graphViewReply.test.ts — the worker answers a view load before the last-seen write runs: parts, then `done`, and only then the
 * write, whose outcome follows as its own `lastSeenReport`.
 */
import { describe, expect, it, vi } from "vitest";
import type { KnowledgeGraph } from "@seanhogg/builderforce-memory/knowledge";
import { GRAPH_RESULT_ARRAYS, type GraphWorkerReply } from "./graphBuildProtocol";
import type { ViewBuilt } from "./graphBuildJob";
import { replyViewBuilt } from "./graphViewReply";
import type { LastSeenWriteReport } from "./knowledgeLastSeen";

const graph = (n: number): KnowledgeGraph => ({
  scope: { rootId: "r", packs: [], digest: "d" },
  nodes: Array.from({ length: n }, (_, i) => ({ ref: `src:r::f${i}.ts`, kind: "file" })),
  edges: [], findings: [], stats: { sources: n, nodes: n, edges: 0, stale: 0, truncated: false },
} as unknown as KnowledgeGraph);

const builtOf = (writeLastSeen?: () => Promise<LastSeenWriteReport>): ViewBuilt => ({
  graph: graph(10),
  summary: { version: "v", digest: "d", nodes: 10, edges: 0, sources: 10, truncated: false, counts: { files: 10, docs: 0, edges: 0 } },
  ...(writeLastSeen ? { writeLastSeen } : {}),
});

describe("replyViewBuilt", () => {
  it("regression: `done` is sent BEFORE the last-seen write starts, and the report follows as its own message", async () => {
    const order: string[] = [];
    const sent: GraphWorkerReply[] = [];
    let release: (r: LastSeenWriteReport) => void = () => undefined;
    const write = vi.fn(() => { order.push("write-started"); return new Promise<LastSeenWriteReport>((resolve) => { release = resolve; }); });
    const send = (m: GraphWorkerReply): void => { order.push(m.type); sent.push(m); };

    const pending = replyViewBuilt(send, 7, builtOf(write), GRAPH_RESULT_ARRAYS);
    // The reply is out synchronously; the write has only just been asked for.
    expect(order.at(-2)).toBe("done");
    expect(order.at(-1)).toBe("write-started");
    expect(sent.some((m) => m.type === "lastSeenReport")).toBe(false);

    release({ outcome: "written", bytes: 5, ms: 3, mode: "delta" });
    await pending;
    expect(sent.at(-1)).toEqual({ type: "lastSeenReport", id: 7, report: { outcome: "written", bytes: 5, ms: 3, mode: "delta" } });
    expect(order.indexOf("done")).toBeLessThan(order.indexOf("lastSeenReport"));
  });

  it("a write that fails is reported as an error outcome (never an unhandled rejection)", async () => {
    const sent: GraphWorkerReply[] = [];
    await replyViewBuilt((m) => sent.push(m), 1, builtOf(() => Promise.reject(new Error("disk full"))), GRAPH_RESULT_ARRAYS);
    expect(sent.at(-1)).toMatchObject({ type: "lastSeenReport", id: 1, report: { outcome: "error", error: "disk full" } });
  });

  it("with no write to run it sends the graph and its done, and nothing else", async () => {
    const sent: GraphWorkerReply[] = [];
    await replyViewBuilt((m) => sent.push(m), 2, builtOf(), GRAPH_RESULT_ARRAYS);
    expect(sent.at(-1)).toMatchObject({ type: "done", id: 2 });
    expect(sent.some((m) => m.type === "lastSeenReport")).toBe(false);
  });

  it("a result over the transfer budget throws before `done` and the write never starts", () => {
    const write = vi.fn(async () => ({ outcome: "written", bytes: 1, ms: 1 }) as LastSeenWriteReport);
    const huge = { ...builtOf(write), graph: graph(5) };
    // One item bigger than a part (8 MB) is refused by the bounded sender, whatever the budget.
    (huge.graph.nodes as unknown[])[0] = { ref: "x".repeat(9 * 1024 * 1024) };
    expect(() => replyViewBuilt(() => undefined, 4, huge, GRAPH_RESULT_ARRAYS)).toThrow(/result_over_budget/);
    expect(write).not.toHaveBeenCalled();
  });
});
