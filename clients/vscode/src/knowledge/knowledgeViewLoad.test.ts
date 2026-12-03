import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  graphInputs: vi.fn(),
  viewGraphOffThread: vi.fn(),
  lastSeenOffThread: vi.fn(),
  boundsOf: vi.fn(() => undefined as unknown),
}));

vi.mock("./knowledgeService", () => ({ graphInputs: mocks.graphInputs }));
vi.mock("./graphWorker", () => ({ viewGraphOffThread: mocks.viewGraphOffThread, lastSeenOffThread: mocks.lastSeenOffThread }));
vi.mock("./graphBudget", () => ({ boundsOf: mocks.boundsOf, boundsLine: () => "bounded" }));

import { KNOWLEDGE_GRAPH_PART } from "./knowledgeProtocol";
import { loadForwarded, readLastSeenForwarded } from "./knowledgeViewLoad";

const timer = () => ({ phase: <T,>(_name: string, fn: () => T): T => fn(), note: vi.fn() }) as never;
const head = { scope: { rootId: "r", packs: [], digest: "d" }, nodes: [], edges: [], findings: [] };
const summary = { version: "v1", digest: "d", nodes: 3, edges: 1, sources: 2, truncated: false, counts: { files: 2 } };
const part = (key: string, n: number) => ({ type: "part" as const, key, items: Array.from({ length: n }, (_, i) => ({ i })) });

const host = (post = vi.fn()) => ({ secrets: {} as never, post });

beforeEach(() => { vi.clearAllMocks(); mocks.graphInputs.mockResolvedValue({ rootId: "r", folderPath: "/w" }); });

describe("loadForwarded", () => {
  it("posts each worker part as a frame under the load id, and counts the items per array in the reply", async () => {
    mocks.viewGraphOffThread.mockImplementation(async (_args: unknown, sink: (p: unknown) => unknown) => {
      sink(part("nodes", 2)); sink(part("nodes", 1)); sink(part("edges", 4));
      return { unchanged: false, head, summary };
    });
    const post = vi.fn();
    const out = await loadForwarded(host(post), { rootId: "r", query: {}, loadId: "graph-1" }, timer());
    expect(post).toHaveBeenCalledTimes(3);
    expect(post).toHaveBeenCalledWith({ type: KNOWLEDGE_GRAPH_PART, loadId: "graph-1", part: part("edges", 4) });
    expect(out).toEqual({ kind: "graph", summary, reply: { forwardedGraph: { loadId: "graph-1", head, version: "v1", parts: { nodes: 3, edges: 4 } } } });
  });

  it("hands the post's own answer back to the worker (the webview taking the part is the backpressure)", async () => {
    const taken = Promise.resolve(true);
    let returned: unknown;
    mocks.viewGraphOffThread.mockImplementation(async (_args: unknown, sink: (p: unknown) => unknown) => {
      returned = sink(part("nodes", 1));
      return { unchanged: true, version: "v1" };
    });
    await loadForwarded(host(vi.fn(() => taken)), { rootId: "r", query: {}, loadId: "graph-1" }, timer());
    expect(returned).toBe(taken);
  });

  it("answers `unchanged` with the version, and sends no head", async () => {
    mocks.viewGraphOffThread.mockResolvedValue({ unchanged: true, version: "v1" });
    expect(await loadForwarded(host(), { rootId: "r", query: {}, loadId: "graph-1", knownVersion: "v1" }, timer())).toEqual({ kind: "unchanged", reply: { unchanged: { version: "v1" } } });
    expect(mocks.viewGraphOffThread.mock.calls[0]![0]).toMatchObject({ knownVersion: "v1" });
  });

  it("answers none when this machine holds no review of the root, or the build was dropped", async () => {
    mocks.graphInputs.mockResolvedValueOnce(undefined);
    expect(await loadForwarded(host(), { rootId: "r", query: {}, loadId: "g" }, timer())).toEqual({ kind: "none" });
    expect(mocks.viewGraphOffThread).not.toHaveBeenCalled();
    mocks.viewGraphOffThread.mockResolvedValue(null);
    expect(await loadForwarded(host(), { rootId: "r", query: {}, loadId: "g" }, timer())).toEqual({ kind: "none" });
  });

  it("passes the last-seen target and the report callback to the worker, and the abort signal", async () => {
    mocks.viewGraphOffThread.mockResolvedValue({ unchanged: true, version: "v" });
    const onLastSeen = vi.fn();
    const lastSeen = { storageDir: "/s", key: "k", scopes: [] };
    const abort = new AbortController();
    await loadForwarded(host(), { rootId: "r", query: {}, loadId: "g", lastSeen, onLastSeen }, timer(), abort.signal);
    const [args, , signal] = mocks.viewGraphOffThread.mock.calls[0]!;
    expect(args).toMatchObject({ lastSeen, onLastSeen });
    expect(signal).toBe(abort.signal);
  });

  it("notes what the bound cut in the load's trace", async () => {
    mocks.boundsOf.mockReturnValueOnce({ reasons: ["nodes"] });
    mocks.viewGraphOffThread.mockResolvedValue({ unchanged: false, head, summary });
    const t = timer();
    await loadForwarded(host(), { rootId: "r", query: {}, loadId: "g" }, t);
    expect((t as unknown as { note: ReturnType<typeof vi.fn> }).note).toHaveBeenCalledWith({ bounds: "bounded", boundReasons: ["nodes"] });
  });
});

describe("readLastSeenForwarded", () => {
  const target = { storageDir: "/s", key: "k", loadId: "seen-1" };

  it("answers a miss with why", async () => {
    mocks.lastSeenOffThread.mockResolvedValue({ miss: "no file" });
    expect(await readLastSeenForwarded({ post: vi.fn() }, target, timer())).toEqual({ kind: "miss", reason: "no file" });
  });

  it("forwards the remembered graph's parts and counts them, with the scopes and root the file held", async () => {
    const seen = { rootId: "r", scopes: [{ rootId: "r" }] };
    mocks.lastSeenOffThread.mockImplementation(async (_t: unknown, sink: (p: unknown) => unknown) => {
      sink(part("nodes", 5));
      return { head, summary: { ...summary, seen } };
    });
    const post = vi.fn();
    const out = await readLastSeenForwarded({ post }, target, timer());
    expect(post).toHaveBeenCalledWith({ type: KNOWLEDGE_GRAPH_PART, loadId: "seen-1", part: part("nodes", 5) });
    expect(out).toMatchObject({ kind: "seen", reply: { forwardedLastSeen: { loadId: "seen-1", rootId: "r", scopes: seen.scopes, head, parts: { nodes: 5 } } } });
  });

  it("names the head's own root when the summary carries none", async () => {
    mocks.lastSeenOffThread.mockResolvedValue({ head, summary });
    const out = await readLastSeenForwarded({ post: vi.fn() }, target, timer());
    expect(out).toMatchObject({ kind: "seen", reply: { forwardedLastSeen: { rootId: "r", scopes: [] } } });
  });
});
