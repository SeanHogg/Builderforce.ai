/**
 * The live view's own listing of a root is the SAME file set the plan and review walk: a workspace folder nested inside the
 * root is another root's tree, so the live listing leaves it out (`createDirectorySource({ workspaceFolders })`).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { FsDirectorySource } from "@builderforce/agent-tools/knowledge";

const enc = new TextEncoder();
const mocks = vi.hoisted(() => ({
  source: undefined as FsDirectorySource | undefined,
  /** The fs-level watcher callback the directory source registered (what the editor's file watcher would call). */
  emitFs: undefined as ((paths: string[]) => void) | undefined,
  /** What the live view handed `watchFileEdits`: the source whose `watch` it listens on. */
  watched: undefined as { source: FsDirectorySource } | undefined,
  tree: {
    "/w/README.md": "# Hi",
    "/w/src/a.ts": "a",
    "/w/pkg/b.ts": "b",
    "/w/pkg/deep/c.ts": "c",
  } as Record<string, string>,
}));

vi.mock("./knowledgeViewLoad", () => ({ loadForwarded: vi.fn() }));
vi.mock("./knowledgeService", () => ({
  log: vi.fn(),
  onKnowledgeChanged: () => () => undefined,
  openRoot: () => ({ store: {}, manifest: {} }),
  workspaceFolders: () => [{ path: "/w" }, { path: "/w/pkg" }],
}));
vi.mock("./knowledgeRoots", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./knowledgeRoots")>()),
  rootById: () => ({ rootId: "r", rootPath: "/w", folderPath: "/w", title: "w", rel: "" }),
}));
vi.mock("./vscodeDirectorySource", async (importOriginal) => {
  const actual = await importOriginal<typeof import("./vscodeDirectorySource")>();
  return {
    ...actual,
    createDirectorySource: (opts: Parameters<typeof actual.createDirectorySource>[0]) => {
      const fs = {
        async readDirectory(dir: string) {
          const prefix = `${dir}/`;
          const out = new Map<string, "file" | "dir">();
          for (const p of Object.keys(mocks.tree)) {
            if (!p.startsWith(prefix)) continue;
            const [head, ...rest] = p.slice(prefix.length).split("/");
            out.set(head!, rest.length > 0 ? "dir" : "file");
          }
          return [...out];
        },
        async stat(path: string) { return { mtime: 1, size: (mocks.tree[path] ?? "").length }; },
        async readFile(path: string) { return enc.encode(mocks.tree[path] ?? ""); },
        watch: (_base: string, cb: (paths: string[]) => void) => { mocks.emitFs = cb; return () => undefined; },
      };
      return (mocks.source = actual.createDirectorySource({ ...opts, fs, yieldEvery: 0 }));
    },
  };
});
vi.mock("./rootModules", () => ({ rootModules: async () => ({ aliases: { scopes: [] } }) }));
vi.mock("./knowledgeFs", () => ({ vscodeKnowledgeFs: () => ({}) }));
vi.mock("../git/gitChanges", () => ({ detectPendingChanges: async () => undefined, watchPendingChanges: () => ({ dispose: () => undefined }) }));
vi.mock("../tools/localCapabilities", () => ({ buildLocalCapabilityProvider: () => ({}) }));
vi.mock("@builderforce/agent-tools/knowledge", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@builderforce/agent-tools/knowledge")>()),
  reviewPacks: () => [],
  knownKeysCache: () => ({ invalidate: () => undefined }),
  watchFileEdits: (args: { source: FsDirectorySource }) => { mocks.watched = args; return () => undefined; },
  currentFileHashes: async () => new Map(),
}));
vi.mock("@builderforce/agent-tools/prefetch", () => ({ readPartitions: async () => undefined }));

import { subscribeLiveGraph } from "./knowledgeLive";

beforeEach(() => { vi.useFakeTimers(); mocks.source = undefined; mocks.emitFs = undefined; mocks.watched = undefined; });
afterEach(() => { vi.useRealTimers(); vi.clearAllMocks(); });

describe("the live view's listing of a root", () => {
  it("regression: omits a workspace folder nested inside the root, like the plan's walk", async () => {
    const stop = subscribeLiveGraph({} as never, "r", { onGraph: vi.fn(), onPatch: vi.fn(), forwarded: { stream: "live-1", post: vi.fn(), onGraph: vi.fn() } });
    await vi.advanceTimersByTimeAsync(0);
    expect(mocks.source).toBeDefined();
    const listed: string[] = [];
    for await (const file of mocks.source!.list()) listed.push(file.path);
    stop();
    expect(listed.sort()).toEqual(["README.md", "src/a.ts"]);
    expect(mocks.source!.skippedFolders()).toEqual([{ path: "pkg", reason: "nested-checkout" }]);
  });

  it("regression: the live watch drops events under a nested workspace folder (its own root re-extracts them), keeping the root's own", async () => {
    const stop = subscribeLiveGraph({} as never, "r", { onGraph: vi.fn(), onPatch: vi.fn(), forwarded: { stream: "live-1", post: vi.fn(), onGraph: vi.fn() } });
    for (let i = 0; i < 5; i++) await vi.advanceTimersByTimeAsync(0);
    expect(mocks.watched).toBeDefined();
    const seen: string[][] = [];
    mocks.watched!.source.watch!((paths) => seen.push(paths));
    expect(mocks.emitFs).toBeDefined();
    mocks.emitFs!(["/w/src/a.ts", "/w/pkg/b.ts", "/w/pkg/deep/c.ts"]);
    mocks.emitFs!(["/w/pkg/only.ts"]);
    stop();
    expect(seen).toEqual([["src/a.ts"]]);
  });
});
