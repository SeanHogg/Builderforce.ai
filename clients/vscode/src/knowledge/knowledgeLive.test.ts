import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  log: vi.fn(),
  /** The forwarded load (the worker builds, parts go to the webview): answers a graph by default; args are (host, call, timer, signal). */
  loadForwarded: vi.fn(async (_host: unknown, call: { loadId: string }, _timer?: unknown, _signal?: AbortSignal) => ({
    kind: "graph" as const,
    reply: { forwardedGraph: { loadId: call.loadId, head: { scope: { rootId: "r" }, nodes: [], edges: [], findings: [] }, version: "v1", parts: {} } },
    summary: { version: "v1", digest: "d", counts: {} },
  })),
  reviewed: [] as Array<(rootId: string) => void>,
  onEdited: undefined as ((paths: string[]) => void) | undefined,
  hashes: new Map<string, string>(),
}));

vi.mock("./knowledgeViewLoad", () => ({ loadForwarded: mocks.loadForwarded }));
vi.mock("./knowledgeService", () => ({
  log: mocks.log,
  onKnowledgeChanged: (cb: (rootId: string) => void) => { mocks.reviewed.push(cb); return () => undefined; },
  openRoot: () => ({ store: {}, manifest: {} }),
  workspaceFolders: () => [],
}));
vi.mock("./knowledgeRoots", () => ({ rootById: () => ({ rootId: "r", rootPath: "/w", folderPath: "/w", title: "w" }) }));
vi.mock("./vscodeDirectorySource", () => ({ createDirectorySource: () => ({}) }));
vi.mock("./rootModules", () => ({ rootModules: async () => ({ aliases: { scopes: [] } }) }));
vi.mock("./knowledgeFs", () => ({ vscodeKnowledgeFs: () => ({}) }));
vi.mock("../git/gitChanges", () => ({ detectPendingChanges: async () => undefined, watchPendingChanges: () => ({ dispose: () => undefined }) }));
vi.mock("../tools/localCapabilities", () => ({ buildLocalCapabilityProvider: () => ({}) }));
vi.mock("@builderforce/agent-tools/knowledge", () => ({
  reviewPacks: () => [],
  knownKeysCache: () => ({ invalidate: () => undefined }),
  watchFileEdits: (args: { onEdited?(paths: string[]): void }) => { mocks.onEdited = args.onEdited; return () => undefined; },
  currentFileHashes: async () => new Map(mocks.hashes),
}));
vi.mock("@builderforce/agent-tools/prefetch", () => ({ readPartitions: async () => undefined }));

import { FULL_REFRESH_MIN_MS, subscribeLiveGraph } from "./knowledgeLive";
import { beginRootLoad } from "./rootLoads";
import { GRAPH_BUILD_ABORTED } from "./graphBuildErrors";
import { PATCH_MAX_FILES } from "./livePatch";

const secrets = {} as never;
/** `onGraph` is the forwarded refresh's push (a head + summary, never a graph): aliased at the top for the assertions. */
const handlers = () => {
  const onGraph = vi.fn();
  return { onGraph, onPatch: vi.fn(), forwarded: { stream: "live-1", post: vi.fn(), onGraph } };
};
/** Past the whole-graph refresh window (which opens from the subscription: the Run's own load). */
const WINDOW = FULL_REFRESH_MIN_MS + 1_000;

beforeEach(() => { vi.useFakeTimers(); mocks.reviewed.length = 0; mocks.onEdited = undefined; mocks.hashes.clear(); });
afterEach(() => { vi.useRealTimers(); vi.clearAllMocks(); });

async function refreshOnce(queryOf?: (rootId: string) => { focus?: string[]; maxNodes?: number } | undefined) {
  const stop = subscribeLiveGraph(secrets, "r", handlers(), queryOf);
  await vi.advanceTimersByTimeAsync(0);
  mocks.reviewed[0]!("r");
  await vi.advanceTimersByTimeAsync(WINDOW);
  stop();
}

describe("the editor's Live refresh of a running root", () => {
  it("re-reads the graph by the query the view last loaded the root with", async () => {
    await refreshOnce(() => ({ focus: ["src:r::a.md"], maxNodes: 50 }));
    expect(mocks.loadForwarded).toHaveBeenCalledWith(
      expect.objectContaining({ secrets }), expect.objectContaining({ rootId: "r", query: { focus: ["src:r::a.md"], maxNodes: 50 } }), expect.anything(), expect.any(AbortSignal),
    );
  });

  it("asks that of the root it watches, and falls back to an unfocused read when the view recorded none", async () => {
    const queryOf = vi.fn(() => undefined);
    await refreshOnce(queryOf);
    expect(queryOf).toHaveBeenCalledWith("r");
    expect(mocks.loadForwarded).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ rootId: "r", query: {} }), expect.anything(), expect.any(AbortSignal));
  });

  it("aborts the build in flight on unlive, and an aborted build is a quiet return (not an error, no push)", async () => {
    let signal: AbortSignal | undefined;
    mocks.loadForwarded.mockImplementationOnce((_h: unknown, _c: unknown, _t?: unknown, abort?: AbortSignal) => {
      signal = abort;
      return new Promise((_resolve, reject) => {
        signal?.addEventListener("abort", () => reject(Object.assign(new Error(GRAPH_BUILD_ABORTED), { code: GRAPH_BUILD_ABORTED })));
      }) as never;
    });
    const h = handlers();
    const stop = subscribeLiveGraph(secrets, "r", h);
    await vi.advanceTimersByTimeAsync(0);
    mocks.reviewed[0]!("r");
    await vi.advanceTimersByTimeAsync(WINDOW);
    expect(signal?.aborted).toBe(false);
    stop();
    expect(signal?.aborted).toBe(true);
    await vi.advanceTimersByTimeAsync(0);
    expect(mocks.log).not.toHaveBeenCalledWith("live refresh", expect.anything());
    expect(h.onGraph).not.toHaveBeenCalled();
  });

  it("one build per root: a refresh does not start while the view's own load of the root runs, and runs at once when it is asked again", async () => {
    const view = beginRootLoad("r");
    const h = handlers();
    const stop = subscribeLiveGraph(secrets, "r", h);
    await vi.advanceTimersByTimeAsync(0);
    mocks.reviewed[0]!("r");
    await vi.advanceTimersByTimeAsync(WINDOW);
    expect(mocks.loadForwarded).not.toHaveBeenCalled(); // skipped: the view's load brings a fresh graph
    view.end(); // the skipped refresh asks again by itself: no top-up is lost
    await vi.advanceTimersByTimeAsync(0);
    expect(mocks.loadForwarded).toHaveBeenCalledTimes(1);
    stop();
  });

  it("a view load of the root stops the refresh building for it (quietly)", async () => {
    let signal: AbortSignal | undefined;
    mocks.loadForwarded.mockImplementationOnce((_h: unknown, _c: unknown, _t?: unknown, abort?: AbortSignal) => {
      signal = abort;
      return new Promise((_resolve, reject) => {
        signal?.addEventListener("abort", () => reject(Object.assign(new Error(GRAPH_BUILD_ABORTED), { code: GRAPH_BUILD_ABORTED })));
      }) as never;
    });
    const h = handlers();
    const stop = subscribeLiveGraph(secrets, "r", h);
    await vi.advanceTimersByTimeAsync(0);
    mocks.reviewed[0]!("r");
    await vi.advanceTimersByTimeAsync(WINDOW);
    expect(signal?.aborted).toBe(false);
    const view = beginRootLoad("r");
    expect(signal?.aborted).toBe(true);
    await vi.advanceTimersByTimeAsync(0);
    expect(h.onGraph).not.toHaveBeenCalled();
    view.end();
    stop();
  });

  it("builds nothing on its own: subscribed with nothing changed, no graph is ever re-read", async () => {
    const h = handlers();
    const stop = subscribeLiveGraph(secrets, "r", h);
    await vi.advanceTimersByTimeAsync(5 * WINDOW);
    expect(mocks.loadForwarded).not.toHaveBeenCalled();
    expect(h.onGraph).not.toHaveBeenCalled();
    stop();
  });

  it("coalesces a burst of refresh triggers into one rebuild (throttle, not one-per-event)", async () => {
    const h = handlers();
    const stop = subscribeLiveGraph(secrets, "r", h);
    await vi.advanceTimersByTimeAsync(0);
    // A burst: several triggers land in the same tick.
    mocks.reviewed[0]!("r");
    mocks.reviewed[0]!("r");
    mocks.reviewed[0]!("r");
    await vi.advanceTimersByTimeAsync(WINDOW);
    // The burst produced ONE rebuild + push, not three.
    expect(mocks.loadForwarded).toHaveBeenCalledTimes(1);
    expect(h.onGraph).toHaveBeenCalledTimes(1);
    stop();
  });

  it("throttles rebuilds to one per window: the first waits for the window opened by the Run's load, the next for its own", async () => {
    const h = handlers();
    const stop = subscribeLiveGraph(secrets, "r", h);
    await vi.advanceTimersByTimeAsync(0);
    mocks.reviewed[0]!("r");
    await vi.advanceTimersByTimeAsync(FULL_REFRESH_MIN_MS - 2_000);
    expect(h.onGraph).not.toHaveBeenCalled(); // the Run's own load is still fresh
    await vi.advanceTimersByTimeAsync(3_000);
    expect(h.onGraph).toHaveBeenCalledTimes(1);
    // Another trigger right away: the window is open again from that rebuild.
    mocks.reviewed[0]!("r");
    await vi.advanceTimersByTimeAsync(1_000);
    expect(h.onGraph).toHaveBeenCalledTimes(1); // still one push
    await vi.advanceTimersByTimeAsync(FULL_REFRESH_MIN_MS); // window elapses -> the trailing rebuild runs
    expect(h.onGraph).toHaveBeenCalledTimes(2);
    stop();
  });

  it("a build on the version the view already holds is answered `unchanged`: nothing is pushed, and the next ask names that version", async () => {
    const h = handlers();
    const stop = subscribeLiveGraph(secrets, "r", h);
    await vi.advanceTimersByTimeAsync(0);
    mocks.reviewed[0]!("r");
    await vi.advanceTimersByTimeAsync(WINDOW);
    expect(h.onGraph).toHaveBeenCalledTimes(1);
    mocks.loadForwarded.mockResolvedValueOnce({ kind: "unchanged", reply: { unchanged: { version: "v1" } } } as never);
    mocks.reviewed[0]!("r");
    await vi.advanceTimersByTimeAsync(WINDOW);
    expect(mocks.loadForwarded).toHaveBeenCalledTimes(2);
    expect(mocks.loadForwarded.mock.calls[1]![1]).toMatchObject({ knownVersion: "v1" });
    expect(h.onGraph).toHaveBeenCalledTimes(1);
    stop();
  });

  it("regression: each refresh's parts travel under an id of this subscription's stream, never reused", async () => {
    const h = handlers();
    const stop = subscribeLiveGraph(secrets, "r", h);
    await vi.advanceTimersByTimeAsync(0);
    mocks.reviewed[0]!("r");
    await vi.advanceTimersByTimeAsync(WINDOW);
    mocks.reviewed[0]!("r");
    await vi.advanceTimersByTimeAsync(WINDOW);
    const ids = mocks.loadForwarded.mock.calls.map((c) => (c[1] as { loadId: string }).loadId);
    expect(ids).toEqual(["live-live-1-1", "live-live-1-2"]);
    stop();
  });
});

describe("the editor's Live deltas of a running root", () => {
  it("an edited batch becomes a patch, never a rebuild per change; the whole graph follows once per window", async () => {
    mocks.hashes.set("src/a.ts", "h1");
    const h = handlers();
    const stop = subscribeLiveGraph(secrets, "r", h);
    await vi.advanceTimersByTimeAsync(0);
    mocks.hashes.set("src/a.ts", "h2"); // the watcher re-extracted it by its new hash
    mocks.onEdited!(["src/a.ts"]);
    mocks.onEdited!(["src/a.ts"]); // same content again: nothing moves on screen
    await vi.advanceTimersByTimeAsync(10);
    expect(h.onPatch).toHaveBeenCalledTimes(1);
    expect(h.onPatch.mock.calls[0]![0]).toMatchObject({ rootId: "r", files: ["src:r::src/a.ts"], stale: ["src:r::src/a.ts"], changed: ["src/a.ts"], edited: ["src/a.ts"] });
    expect(mocks.loadForwarded).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(WINDOW);
    expect(mocks.loadForwarded).toHaveBeenCalledTimes(1);
    stop();
  });

  it("regression: a review landing clears the files the batches saw, so the next patch does not refill the changed set", async () => {
    mocks.hashes.set("src/a.ts", "h1");
    mocks.hashes.set("src/b.ts", "g1");
    const h = handlers();
    const stop = subscribeLiveGraph(secrets, "r", h);
    await vi.advanceTimersByTimeAsync(0);
    mocks.hashes.set("src/a.ts", "h2");
    mocks.onEdited!(["src/a.ts"]);
    await vi.advanceTimersByTimeAsync(10);
    expect(h.onPatch.mock.calls[0]![0]).toMatchObject({ changed: ["src/a.ts"], edited: ["src/a.ts"] });
    mocks.reviewed[0]!("r"); // the review read a.ts
    await vi.advanceTimersByTimeAsync(10);
    mocks.hashes.set("src/b.ts", "g2");
    mocks.onEdited!(["src/b.ts"]);
    await vi.advanceTimersByTimeAsync(10);
    const patch = h.onPatch.mock.calls.at(-1)![0] as { changed: string[]; edited: string[] };
    expect(patch.edited).toEqual(["src/b.ts"]);
    expect(patch.changed).toEqual(["src/b.ts"]); // a.ts is not back
    stop();
  });

  it(`a batch of more than ${PATCH_MAX_FILES} files (a branch switch) is the throttled full refresh, not a patch`, async () => {
    const h = handlers();
    const stop = subscribeLiveGraph(secrets, "r", h);
    await vi.advanceTimersByTimeAsync(0);
    mocks.onEdited!(Array.from({ length: PATCH_MAX_FILES + 1 }, (_, i) => `f${i}.ts`));
    await vi.advanceTimersByTimeAsync(WINDOW);
    expect(h.onPatch).not.toHaveBeenCalled();
    expect(mocks.loadForwarded).toHaveBeenCalledTimes(1);
    expect(h.onGraph.mock.calls[0]![0].changed).toHaveLength(PATCH_MAX_FILES + 1);
    stop();
  });
});
