import { afterEach, expect, it, vi } from "vitest";
import { srcRef, type KnowledgeGraph } from "@seanhogg/builderforce-memory/knowledge";
import { buildSeedGraph, seedCodeCards, type SeedGraphRequest } from "@builderforce/agent-tools/knowledge-index";
import { configureHostKnowledgeIndex, workspaceKnowledgeIndex } from "./hostKnowledgeIndex";
import { knowledgeRootId } from "../knowledgeRoots";

const worker = vi.hoisted(() => ({ build: vi.fn() }));
vi.mock("../graphWorker", () => ({ buildOffThread: worker.build }));

const folder = "/workspace";
const rootId = knowledgeRootId(folder);
const file = "src/shared.ts";
const id = srcRef(rootId, file);

function reviewGraph(): KnowledgeGraph {
  return {
    scope: { rootId, packs: ["code"], digest: "review" },
    nodes: [{ ref: id, kind: "file", label: file, pack: "code", importance: 1, origin: "extracted", badges: { doc: "review-only-term" } }],
    edges: [], findings: [], stats: { sources: 1, nodes: 1, edges: 0, stale: 0, truncated: false },
  };
}

function workspace(onError = vi.fn()) {
  configureHostKnowledgeIndex({
    workspaceRoots: () => [folder],
    // The installed gate's identical files still have distinct paths and cards even with zero symbols.
    symbolFiles: async () => [{ path: file, symbols: [] }, { path: "src/other.ts", symbols: [] }],
    embedder: async () => undefined, idle: () => {}, onError,
  });
  return workspaceKnowledgeIndex(folder);
}

afterEach(() => {
  configureHostKnowledgeIndex({ workspaceRoots: () => [] });
  worker.build.mockReset();
});

it("awaits the workspace seed worker before publishing a review and keeps the old index readable in flight", async () => {
  let release!: () => void;
  const gate = new Promise<void>((r) => { release = r; });
  let started!: (request: SeedGraphRequest) => void;
  const starting = new Promise<SeedGraphRequest>((r) => { started = r; });
  worker.build.mockImplementation(async (request: SeedGraphRequest) => {
    started(request);
    await gate;
    return buildSeedGraph(request);
  });

  const index = workspace();
  let published = false;
  const review = index.upsertFromGraph(reviewGraph()).then(() => { published = true; });
  const request = await starting;
  expect(request).toMatchObject({ kind: "seed", rootId });
  expect(request.extracted.map((entry) => entry.sourceRef).sort()).toEqual([srcRef(rootId, "src/other.ts"), id]);
  expect(await index.search(file)).toEqual([]);
  expect(published).toBe(false);
  release();
  await review;
  expect(worker.build).toHaveBeenCalledTimes(1);
  expect((await index.recall(file, { k: 1 })).hits[0]?.meta?.text).toContain("review-only-term");
  expect((await index.search("src/other.ts"))[0]?.tier).toBe("exact");
});

it("publishes the reviewed graph and reports a failed seed worker", async () => {
  const failure = new Error("seed worker exited");
  const onError = vi.fn();
  worker.build.mockRejectedValue(failure);
  const index = workspace(onError);
  await index.upsertFromGraph(reviewGraph());
  expect(onError).toHaveBeenCalledTimes(1);
  expect(onError).toHaveBeenCalledWith(failure);
  expect((await index.search(file))[0]?.id).toBe(id);
});

it("drops a seed result cancelled while the chunk was in the worker", async () => {
  const controller = new AbortController();
  const index = workspace();
  const upsert = vi.spyOn(index, "upsertGraph");
  const previous = new Set(["old"]);
  const result = await seedCodeCards(index, [{ path: file, symbols: [] }], {
    previous, signal: controller.signal,
    build: async (chunk, signal) => {
      expect(signal).toBe(controller.signal);
      controller.abort();
      return buildSeedGraph(chunk);
    },
  });
  expect(upsert).not.toHaveBeenCalled();
  expect(result).toEqual(previous);
});
