/**
 * graphBuildJob.cache.test.ts — AE-G077 Phase 4: the graph worker keeps the last few built view graphs. A reopen on an unchanged
 * file is answered without a rebuild; a change that keeps every count (a finding's text) still moves the version, and the new version
 * is sent; the last-seen write can be deferred until after the reply.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const built = vi.hoisted(() => ({ graph: undefined as unknown, calls: 0 }));
vi.mock("@builderforce/agent-tools/knowledge", async (importOriginal) => {
  const real = await importOriginal<typeof import("@builderforce/agent-tools/knowledge")>();
  return { ...real, buildStoredGraph: async () => { built.calls += 1; return built.graph; } };
});

import { mkdtemp, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { KnowledgeGraph } from "@seanhogg/builderforce-memory/knowledge";
import { runViewBuild, type FolderStores, type ViewBuilt } from "./graphBuildJob";
import { graphVersionOf, type StoredGraphRequest } from "./graphBuildProtocol";
import { VIEW_CACHE_KEPT, ViewGraphCache, viewKeyOf } from "./graphViewCache";
import { readLastSeen } from "./knowledgeLastSeen";

const graphWith = (n: number, finding: string): KnowledgeGraph => ({
  scope: { rootId: "root", packs: ["code"], digest: "same-digest" },
  nodes: Array.from({ length: n }, (_, i) => ({ ref: `src:root::f${i}.ts`, kind: "file", pack: "code", importance: 1, origin: "extracted", sourceHash: "h" })),
  edges: [],
  findings: [{ id: "f1", rule: "r", message: finding, nodes: [], severity: "info" }],
  stats: { sources: n, nodes: n, edges: 0, stale: 0, truncated: false },
} as unknown as KnowledgeGraph);

/** A store whose file signature the test moves. */
function storesAt(signature: { value: string | undefined }): FolderStores {
  return () => ({ store: {} as never, manifest: {} as never, signature: () => signature.value });
}
const request = (extra: Partial<StoredGraphRequest> = {}): StoredGraphRequest => ({ kind: "stored", folderPath: "/ws", rootId: "root", view: true, knownVersion: "", ...extra });
const carried = (r: Awaited<ReturnType<typeof runViewBuild>>): ViewBuilt => { if (!r || "unchanged" in r) throw new Error("expected a graph"); return r; };

let dir = "";
beforeEach(async () => { built.calls = 0; dir = await mkdtemp(join(tmpdir(), "bf-view-cache-")); });
afterEach(async () => { await rm(dir, { recursive: true, force: true }); });

describe("the worker's view graph cache", () => {
  it("regression: a reopen at the same version on an unchanged file answers `unchanged` WITHOUT a rebuild", async () => {
    const cache = new ViewGraphCache();
    const sig = { value: "s1" };
    built.graph = graphWith(5, "first");
    const first = carried(await runViewBuild(request(), storesAt(sig), { cache }));
    expect(built.calls).toBe(1);

    const again = await runViewBuild(request({ knownVersion: first.summary.version }), storesAt(sig), { cache });
    expect(again).toEqual({ unchanged: true, version: first.summary.version });
    expect(built.calls).toBe(1); // the cached graph answered
  });

  it("a view that holds nothing is sent the cached graph, again without a rebuild", async () => {
    const cache = new ViewGraphCache();
    const sig = { value: "s1" };
    built.graph = graphWith(5, "first");
    const first = carried(await runViewBuild(request(), storesAt(sig), { cache }));
    const second = carried(await runViewBuild(request({ knownVersion: "" }), storesAt(sig), { cache }));
    expect(second.graph).toBe(first.graph);
    expect(built.calls).toBe(1);
  });

  it("regression: a findings change with every count unchanged still moves the version, and the new version is sent", async () => {
    const cache = new ViewGraphCache();
    const sig = { value: "s1" };
    built.graph = graphWith(5, "first wording");
    const first = carried(await runViewBuild(request(), storesAt(sig), { cache }));

    // The index was written (the file's signature moved); the finding's text changed, the counts did not.
    sig.value = "s2";
    built.graph = graphWith(5, "second wording");
    const reopened = await runViewBuild(request({ knownVersion: first.summary.version }), storesAt(sig), { cache });
    const next = carried(reopened);
    expect(built.calls).toBe(2);
    expect(next.summary.version).not.toBe(first.summary.version);
    expect(next.summary.version).toBe(graphVersionOf(graphWith(5, "second wording")));
    // Even if the file's signature did NOT move (a store that cannot say), the content version alone tells the two graphs apart.
    expect(graphVersionOf(graphWith(5, "first wording"))).not.toBe(graphVersionOf(graphWith(5, "second wording")));
  });

  it("a store that cannot sign its file is never answered from the cache", async () => {
    const cache = new ViewGraphCache();
    built.graph = graphWith(3, "x");
    await runViewBuild(request(), storesAt({ value: undefined }), { cache });
    await runViewBuild(request(), storesAt({ value: undefined }), { cache });
    expect(built.calls).toBe(2);
    expect(cache.size).toBe(0);
  });

  it("keeps the last few graphs per (root, query): the oldest is evicted past the limit, and a query is its own entry", async () => {
    const cache = new ViewGraphCache();
    const sig = { value: "s" };
    built.graph = graphWith(2, "x");
    for (let i = 0; i < VIEW_CACHE_KEPT + 2; i += 1) await runViewBuild(request({ rootId: `root-${i}` }), storesAt(sig), { cache });
    expect(cache.size).toBe(VIEW_CACHE_KEPT);
    expect(viewKeyOf(request({ focus: ["a"] }))).not.toBe(viewKeyOf(request()));
    expect(viewKeyOf(request({ maxNodes: 5 }))).not.toBe(viewKeyOf(request()));
  });
});

describe("deferring the last-seen write", () => {
  it("regression: with deferLastSeen the build writes nothing; the thunk it hands back does", async () => {
    built.graph = graphWith(4, "x");
    const lastSeen = { storageDir: dir, key: "k", scopes: [] };
    const out = carried(await runViewBuild(request({ lastSeen }), storesAt({ value: "s" }), { deferLastSeen: true }));
    expect(out.summary).not.toHaveProperty("lastSeen");
    expect(await readdir(dir)).toEqual([]); // nothing on disk when the reply could already be sent
    const report = await out.writeLastSeen!();
    expect(report).toMatchObject({ outcome: "written", mode: "full" });
    expect((await readLastSeen(dir, "k"))?.graph.nodes).toHaveLength(4);
  });

  it("without deferLastSeen the write stays inline and the summary carries it (the host fallback)", async () => {
    built.graph = graphWith(4, "x");
    const out = carried(await runViewBuild(request({ lastSeen: { storageDir: dir, key: "k", scopes: [] } }), storesAt({ value: "s" })));
    expect(out.summary.lastSeen).toMatchObject({ outcome: "written" });
    expect(out.writeLastSeen).toBeUndefined();
  });
});
