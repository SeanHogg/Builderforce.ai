/**
 * knowledgeLive.forwarded.test.ts — AE-G077 Phase 4: the production live refresh is built in the graph worker and FORWARDED.
 * A refresh the view already holds sends nothing; a changed one reaches the handler as the worker's parts and a head, and the host
 * never calls `loadGraph` (the call that assembles and parses the whole graph on its heap).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  log: vi.fn(),
  loadGraph: vi.fn(),
  reviewed: [] as Array<(rootId: string) => void>,
  viewGraphOffThread: vi.fn(),
}));

vi.mock("./knowledgeService", () => ({
  loadGraph: mocks.loadGraph,
  graphInputs: async () => ({ folderPath: "/w", rootId: "r", partitions: undefined }),
  log: mocks.log,
  onKnowledgeChanged: (cb: (rootId: string) => void) => { mocks.reviewed.push(cb); return () => undefined; },
  openRoot: () => ({ store: {}, manifest: {} }),
  workspaceFolders: () => [],
}));
vi.mock("./graphWorker", () => ({ viewGraphOffThread: mocks.viewGraphOffThread, lastSeenOffThread: vi.fn() }));
vi.mock("./graphBudget", () => ({ boundsOf: () => undefined, boundsLine: () => "" }));
vi.mock("./knowledgeRoots", () => ({ rootById: () => ({ rootId: "r", rootPath: "/w", folderPath: "/w", title: "w" }) }));
vi.mock("./vscodeDirectorySource", () => ({ createDirectorySource: () => ({}) }));
vi.mock("./rootModules", () => ({ rootModules: async () => ({ aliases: { scopes: [] } }) }));
vi.mock("./knowledgeFs", () => ({ vscodeKnowledgeFs: () => ({}) }));
vi.mock("../git/gitChanges", () => ({ detectPendingChanges: async () => undefined, watchPendingChanges: () => ({ dispose: () => undefined }) }));
vi.mock("../tools/localCapabilities", () => ({ buildLocalCapabilityProvider: () => ({}) }));
vi.mock("@builderforce/agent-tools/knowledge", () => ({
  reviewPacks: () => [],
  knownKeysCache: () => ({ invalidate: () => undefined }),
  watchFileEdits: () => () => undefined,
  currentFileHashes: async () => new Map(),
}));
vi.mock("@builderforce/agent-tools/prefetch", () => ({ readPartitions: async () => undefined }));

import type { KnowledgeGraph } from "@seanhogg/builderforce-memory/knowledge";
import { FULL_REFRESH_MIN_MS, subscribeLiveGraph } from "./knowledgeLive";
import { KNOWLEDGE_GRAPH_PART } from "./knowledgeProtocol";
import type { ViewGraphSummary } from "./graphBuildProtocol";

const secrets = {} as never;
const WINDOW = FULL_REFRESH_MIN_MS + 1_000;
const head = { scope: { rootId: "r", packs: [], digest: "d1" }, nodes: [], edges: [], findings: [], stats: { sources: 2, nodes: 2, edges: 1, stale: 0, truncated: false } } as unknown as KnowledgeGraph;
const summary: ViewGraphSummary = { version: "v1", digest: "d1", nodes: 2, edges: 1, sources: 2, truncated: false, counts: { files: 2, docs: 0, edges: 1 } };

beforeEach(() => { vi.useFakeTimers(); mocks.reviewed.length = 0; });
afterEach(() => { vi.useRealTimers(); vi.clearAllMocks(); });

describe("the production live refresh forwards from the worker (AE-G077)", () => {
  it("regression: a refresh with no change sends nothing; a changed one forwards the worker's parts and the host never calls loadGraph", async () => {
    const part = { type: "part" as const, key: "nodes", items: [{ ref: "src:r::a.ts" }, { ref: "src:r::b.ts" }] };
    mocks.viewGraphOffThread
      .mockImplementationOnce(async (_args: unknown, forward: (p: typeof part) => void) => { forward(part); return { unchanged: false, head, summary }; })
      .mockImplementationOnce(async () => ({ unchanged: true, version: "v1" }));
    const posted: unknown[] = [];
    const pushed: unknown[] = [];
    const handlers = {
      onPatch: vi.fn(),
      forwarded: { stream: "s1", post: (frame: unknown) => posted.push(frame), onGraph: (push: unknown) => pushed.push(push) },
    };
    const stop = subscribeLiveGraph(secrets, "r", handlers as never);
    await vi.advanceTimersByTimeAsync(0);

    // First refresh: the view holds nothing, so the worker's part is forwarded under a live load id, then the head is pushed.
    mocks.reviewed[0]!("r");
    await vi.advanceTimersByTimeAsync(WINDOW);
    expect(posted).toEqual([{ type: KNOWLEDGE_GRAPH_PART, loadId: "live-s1-1", part }]);
    expect(pushed).toHaveLength(1);
    expect(pushed[0]).toMatchObject({ loadId: "live-s1-1", version: "v1", head: { nodes: [] }, summary, parts: { nodes: 2 } });

    // Second refresh: asked WITH the version just forwarded; the worker says unchanged, so nothing is posted or pushed.
    mocks.reviewed[0]!("r");
    await vi.advanceTimersByTimeAsync(WINDOW);
    expect(mocks.viewGraphOffThread).toHaveBeenCalledTimes(2);
    expect(mocks.viewGraphOffThread.mock.calls[1]![0]).toMatchObject({ knownVersion: "v1" });
    expect(posted).toHaveLength(1);
    expect(pushed).toHaveLength(1);

    expect(mocks.loadGraph).not.toHaveBeenCalled();
    stop();
  });

  it("regression: two overlapping live subscriptions forward under ids of their own streams, so their parts never merge", async () => {
    const part = { type: "part" as const, key: "nodes", items: [{ ref: "src:r::a.ts" }] };
    mocks.viewGraphOffThread.mockImplementation(async (_args: unknown, forward: (p: typeof part) => void) => { forward(part); return { unchanged: false, head, summary }; });
    const posted: Array<{ loadId: string }> = [];
    const subscribe = (stream: string) => subscribeLiveGraph(secrets, "r", {
      onPatch: vi.fn(),
      forwarded: { stream, post: (frame: { loadId: string }) => posted.push(frame), onGraph: vi.fn() },
    } as never);
    const stopA = subscribe("a");
    const stopB = subscribe("b");
    await vi.advanceTimersByTimeAsync(0);
    for (const notify of mocks.reviewed) notify("r");
    // One build per root runs at a time (`rootLoads.ts`): the second subscription's refresh waits for the first, then runs.
    await vi.advanceTimersByTimeAsync(3 * WINDOW);
    expect(posted.map((f) => f.loadId).sort()).toEqual(["live-a-1", "live-b-1"]);
    stopA();
    stopB();
  });
});
