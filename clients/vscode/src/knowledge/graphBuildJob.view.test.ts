/**
 * graphBuildJob.view.test.ts — AE-G077 Phase 4: the worker's side of a view load. A build that comes to the version the view
 * holds answers `unchanged` (no summary, nothing to send); a full load writes the last-seen file HERE, as a delta after the first.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const built = vi.hoisted(() => ({ graph: undefined as unknown }));
vi.mock("@builderforce/agent-tools/knowledge", async (importOriginal) => {
  const real = await importOriginal<typeof import("@builderforce/agent-tools/knowledge")>();
  return { ...real, buildStoredGraph: async () => built.graph };
});

import { mkdtemp, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { KnowledgeGraph } from "@seanhogg/builderforce-memory/knowledge";
import { isViewLoad, runViewBuild, type FolderStores } from "./graphBuildJob";
import { graphVersionOf, type StoredGraphRequest } from "./graphBuildProtocol";
import { readLastSeen } from "./knowledgeLastSeen";

const graph = (n: number, digest = `d${n}`): KnowledgeGraph => ({
  scope: { rootId: "root", packs: ["code"], digest },
  nodes: Array.from({ length: n }, (_, i) => ({ ref: `src:root::f${i}.ts`, kind: "file", pack: "code", importance: 1, origin: "extracted", sourceHash: "h" })),
  edges: [],
  findings: [],
  stats: { sources: n, nodes: n, edges: 0, stale: 0, truncated: false },
} as unknown as KnowledgeGraph);

const stores: FolderStores = () => ({ store: {} as never, manifest: {} as never });
const request = (extra: Partial<StoredGraphRequest> = {}): StoredGraphRequest => ({ kind: "stored", folderPath: "/ws", rootId: "root", view: true, knownVersion: "", ...extra });

let dir = "";
beforeEach(async () => { dir = await mkdtemp(join(tmpdir(), "bf-view-build-")); });
afterEach(async () => { await rm(dir, { recursive: true, force: true }); });

describe("runViewBuild (AE-G077)", () => {
  it("regression: a build that comes to the version the view holds answers 'unchanged' and writes nothing", async () => {
    built.graph = graph(5);
    const first = await runViewBuild(request(), stores);
    if (!first || "unchanged" in first) throw new Error("the first load must carry a graph");
    expect(first.summary.version).toBe(graphVersionOf(first.graph));
    expect(first.summary.version).toMatch(/^d5:5:/);

    const again = await runViewBuild(request({ knownVersion: first.summary.version, lastSeen: { storageDir: dir, key: "k", scopes: [] } }), stores);
    expect(again).toEqual({ unchanged: true, version: first.summary.version });
    expect(await readdir(dir)).toEqual([]);
  });

  it("a load that moved carries its summary: version, counts, and the worker's last-seen write", async () => {
    built.graph = graph(5);
    const loaded = await runViewBuild(request({ knownVersion: "stale", lastSeen: { storageDir: dir, key: "k", scopes: [] } }), stores);
    if (!loaded || "unchanged" in loaded) throw new Error("expected a graph");
    expect(loaded.summary).toMatchObject({ digest: "d5", nodes: 5, sources: 5, truncated: false, counts: { files: 5 }, lastSeen: { outcome: "written", mode: "full" } });
    expect((await readLastSeen(dir, "k"))?.graph.nodes).toHaveLength(5);
  });

  it("the second load of a moved graph is written as a delta, and reads as the whole graph", async () => {
    // A base big enough that one added node is a small delta: a small graph's delta outweighs half its base and compacts to a full write.
    const lastSeen = { storageDir: dir, key: "k", scopes: [] };
    built.graph = graph(60);
    await runViewBuild(request({ lastSeen }), stores);
    built.graph = graph(61);
    const second = await runViewBuild(request({ lastSeen }), stores);
    if (!second || "unchanged" in second) throw new Error("expected a graph");
    expect(second.summary.lastSeen).toMatchObject({ outcome: "written", mode: "delta" });
    const read = (await readLastSeen(dir, "k"))!;
    expect(read.graph.nodes).toHaveLength(61);
    expect(read.graph.scope.digest).toBe("d61");
    expect(read.graph).toEqual(second.graph);
  });

  it("no knowledge file for the folder answers null", async () => {
    built.graph = graph(1);
    expect(await runViewBuild(request(), () => undefined)).toBeNull();
  });
});

describe("isViewLoad", () => {
  it("is a view load only when it asks for the version answer or the last-seen write", () => {
    expect(isViewLoad(request())).toBe(true);
    expect(isViewLoad({ kind: "stored", folderPath: "/ws", rootId: "r", view: true })).toBe(false);
    expect(isViewLoad({ kind: "stored", folderPath: "/ws", rootId: "r", knownVersion: "v" })).toBe(false);
    expect(isViewLoad({ kind: "pack", file: "x.bfpack" })).toBe(false);
  });
});
