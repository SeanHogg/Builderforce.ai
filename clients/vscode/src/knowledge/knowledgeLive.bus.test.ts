import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  loadGraph: vi.fn(async (_s: unknown, _root: string, _q?: unknown) => ({ scope: { rootId: "r" }, nodes: [], edges: [], findings: [] })),
  stopOwnWatcher: vi.fn(),
  watchFileEdits: vi.fn((_args: { source: { watch?(cb: (paths: string[]) => void): () => void }; onEdited?(paths: string[]): void }) => mocks.stopOwnWatcher),
  fire: undefined as ((paths: string[]) => void) | undefined,
}));

vi.mock("./knowledgeViewLoad", () => ({ loadForwarded: mocks.loadGraph }));
vi.mock("./knowledgeService", () => ({
  log: vi.fn(),
  onKnowledgeChanged: () => () => undefined,
  openRoot: () => ({ store: {}, manifest: {} }),
  workspaceFolders: () => [],
}));
vi.mock("./knowledgeRoots", () => ({ rootById: () => ({ rootId: "r", rootPath: "/w", folderPath: "/w", title: "w" }) }));
vi.mock("./vscodeDirectorySource", () => ({ createDirectorySource: () => ({ watch: (cb: (paths: string[]) => void) => { mocks.fire = cb; return () => undefined; } }) }));
vi.mock("./rootModules", () => ({ rootModules: async () => ({ aliases: { scopes: [] } }) }));
vi.mock("./knowledgeFs", () => ({ vscodeKnowledgeFs: () => ({}) }));
vi.mock("../git/gitChanges", () => ({ detectPendingChanges: async () => undefined, watchPendingChanges: () => ({ dispose: () => undefined }) }));
vi.mock("../tools/localCapabilities", () => ({ buildLocalCapabilityProvider: () => ({}) }));
vi.mock("@builderforce/agent-tools/knowledge", () => ({ reviewPacks: () => [], knownKeysCache: () => ({ invalidate: () => undefined }), watchFileEdits: mocks.watchFileEdits, currentFileHashes: async () => new Map() }));
vi.mock("@builderforce/agent-tools/prefetch", () => ({ readPartitions: async () => undefined }));

import { liveWatcherIdle, publishIndexedFacts, setIndexerWatching } from "./indexLevels";
import { subscribeLiveGraph, type LiveGraphHandlers } from "./knowledgeLive";

const secrets = {} as never;

/** The live stream's handlers: patches to `onPatch`, whole-graph refreshes forwarded to a post that nothing here reads. */
const handlers = (onPatch: LiveGraphHandlers["onPatch"]): LiveGraphHandlers => ({
  onPatch,
  forwarded: { stream: "s", post: vi.fn(), onGraph: vi.fn() },
});

beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { setIndexerWatching("r", false); vi.useRealTimers(); vi.clearAllMocks(); });

describe("the live graph and the background indexer (PRD 41 B6)", () => {
  it("while the indexer watches the root, hears its changed facts and runs no watcher of its own", async () => {
    setIndexerWatching("r", true);
    const onPatch = vi.fn();
    const stop = subscribeLiveGraph(secrets, "r", handlers(onPatch));
    await vi.advanceTimersByTimeAsync(0);
    expect(mocks.watchFileEdits).not.toHaveBeenCalled();
    publishIndexedFacts({ rootId: "r", paths: ["src/a.ts"], kinds: ["structure", "body", "content"] });
    await vi.advanceTimersByTimeAsync(1000);
    expect(onPatch).toHaveBeenCalledTimes(1);
    expect(onPatch.mock.calls[0]![0].changed).toEqual(["src/a.ts"]);
    expect(mocks.loadGraph).not.toHaveBeenCalled(); // a delta, never a rebuild per change
    stop();
  });

  it("switches to its own watcher when the indexer stops (auto-index turned off), and back when it starts again", async () => {
    setIndexerWatching("r", true);
    const onPatch = vi.fn();
    const stop = subscribeLiveGraph(secrets, "r", handlers(onPatch));
    setIndexerWatching("r", false);
    await vi.advanceTimersByTimeAsync(0);
    expect(mocks.watchFileEdits).toHaveBeenCalledTimes(1);
    setIndexerWatching("r", true);
    expect(mocks.stopOwnWatcher).toHaveBeenCalledTimes(1);
    publishIndexedFacts({ rootId: "r", paths: ["src/b.ts"], kinds: ["body"] });
    await vi.advanceTimersByTimeAsync(1000);
    expect(onPatch.mock.calls.at(-1)![0].changed).toEqual(["src/b.ts"]);
    stop();
  });

  it("switching to the indexer waits for the own watcher's batch in flight before it listens", async () => {
    const onPatch = vi.fn();
    const stop = subscribeLiveGraph(secrets, "r", handlers(onPatch));
    await vi.advanceTimersByTimeAsync(0);
    const args = mocks.watchFileEdits.mock.calls[0]![0];
    // The own watcher took a batch (its event arrived through the source's watch) and is still writing it.
    args.source.watch!(() => undefined);
    mocks.fire!(["src/x.ts"]);
    setIndexerWatching("r", true);
    publishIndexedFacts({ rootId: "r", paths: ["src/early.ts"], kinds: ["body"] });
    await vi.advanceTimersByTimeAsync(1000);
    expect(onPatch).not.toHaveBeenCalled(); // not listening yet
    // The other direction: the indexer's first write waits for the same batch.
    let indexerMayWrite = false;
    void liveWatcherIdle("r", 5_000).then(() => { indexerMayWrite = true; });
    await vi.advanceTimersByTimeAsync(10);
    expect(indexerMayWrite).toBe(false);
    args.onEdited!(["src/x.ts"]); // the batch landed
    await vi.advanceTimersByTimeAsync(0);
    expect(indexerMayWrite).toBe(true);
    publishIndexedFacts({ rootId: "r", paths: ["src/late.ts"], kinds: ["body"] });
    await vi.advanceTimersByTimeAsync(1000);
    expect(onPatch.mock.calls.at(-1)![0].changed).toEqual(["src/late.ts", "src/x.ts"]);
    stop();
  });

  it("a watcher still starting when the indexer takes over never installs itself", async () => {
    const stop = subscribeLiveGraph(secrets, "r", handlers(vi.fn()));
    setIndexerWatching("r", true); // before the own watcher's partitions read resolved
    await vi.advanceTimersByTimeAsync(0);
    expect(mocks.watchFileEdits).not.toHaveBeenCalled();
    stop();
  });
});
