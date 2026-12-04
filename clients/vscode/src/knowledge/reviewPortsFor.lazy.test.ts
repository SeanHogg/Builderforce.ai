/**
 * AE-G077 Phase 3: a review of an unchanged tree opens no run-only port. The plan said nothing changed and nothing was removed, so the
 * symbol index, the judge and the knowledge index stay closed (opening them is what a 26k-file root's 0-change review paid for), and
 * they open on demand if a plan gone stale turns out to need them. The plan's Merkle root is the analysis' tree identity.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({
  detail: undefined as unknown,
  judgeConfigured: true,
  editorJudgement: vi.fn(),
  filesUnder: vi.fn(),
  hostIndex: vi.fn(),
  sharedAnalysis: vi.fn(),
  runner: undefined as unknown as (rootId: string, hooks: object) => Promise<unknown>,
}));

vi.mock("vscode", () => ({ workspace: {}, window: {}, l10n: { t: (m: string) => m } }));
vi.mock("../tools/localCapabilities", () => ({ buildLocalCapabilityProvider: () => ({}) }));
vi.mock("../workspace/workspaceSymbols", () => ({ workspaceSymbolIndex: () => ({ filesUnder: h.filesUnder }) }));
vi.mock("./index/hostKnowledgeIndex", () => ({ getHostKnowledgeIndex: h.hostIndex }));
vi.mock("./knowledgeFs", () => ({ vscodeKnowledgeFs: () => ({}) }));
vi.mock("./knowledgeReplica", () => ({ replicaQueueFor: () => ({}) }));
vi.mock("./l3SharedAnalysis", () => ({ sharedAnalysis: h.sharedAnalysis }));
vi.mock("./knowledgeJudgement", () => ({ editorJudgement: h.editorJudgement, judgeConfigured: async () => h.judgeConfigured }));
vi.mock("@builderforce/agent-tools/prefetch", () => ({ readPartitions: async () => undefined }));
vi.mock("@builderforce/agent-tools/node-git-history", () => ({ gitHistoryPort: async () => undefined }));
vi.mock("@builderforce/code/graph", () => ({ repoMapPort: {} }));
vi.mock("@builderforce/agent-tools/knowledge", async (importOriginal) => {
  const original = await importOriginal<typeof import("@builderforce/agent-tools/knowledge")>();
  return {
    ...original,
    workspaceCodeAnalyzers: (deps: { runner: typeof h.runner }) => { h.runner = deps.runner as never; return { analyse: async () => [] }; },
    planKnowledgeReviewDetail: async () => h.detail,
  };
});

import { InMemoryIngestManifest } from "@seanhogg/builderforce-memory/ingest";
import type { KnowledgeFiles } from "./knowledgeStores";
import { reviewPortsFor } from "./reviewPortsFor";
import type { OpenRoot } from "./knowledgeService";

const detailOf = (changed: string[], removed: string[] = []) => ({
  plan: { rootId: "r1", files: 2, byPack: {}, assets: 0, unchanged: 2 - changed.length, changed, removed, skipped: [], estimatedModelCalls: 0, merkleRoot: "merkle-1" },
  files: [], prior: new Map(), extractor: {}, carried: [], planShapeVersion: 2,
});

function openRoot(): OpenRoot {
  return {
    root: { rootId: "r1", rootPath: "/w", folderPath: "/w", rel: "", title: "w" },
    source: { rootId: "r1", title: "w", skippedFolders: () => [], async *list() { /* none: the plan is stubbed */ }, read: async () => undefined },
    store: { facts: async () => [] },
    manifest: new InMemoryIngestManifest(),
    files: { read: async () => undefined, write: async () => undefined } as unknown as KnowledgeFiles,
  } as unknown as OpenRoot;
}

const build = () => reviewPortsFor({ secrets: {} as never, open: openRoot(), recorder: { edges: vi.fn(), signals: vi.fn() } as never, log: vi.fn() });

beforeEach(() => {
  h.judgeConfigured = true;
  h.detail = detailOf([]);
  h.editorJudgement.mockReset().mockResolvedValue({ judge: async () => ({ invalid: 0 }), modelsUsed: () => ["m1"] });
  h.filesUnder.mockReset().mockResolvedValue([{ path: "a.ts", symbols: [] }]);
  h.hostIndex.mockReset().mockResolvedValue({ upsertFromGraph: vi.fn(), discardProvisional: vi.fn(), similar: vi.fn(async () => []) });
  h.sharedAnalysis.mockReset().mockResolvedValue({ extracted: [], snapshot: null });
});

describe("regression: a 0-change review opens no symbol, judge or index port", () => {
  it("regression: plan, full(), the end-of-run discard and the judge-model read open none of them", async () => {
    const ports = build();
    await ports.plan({ force: false });
    const full = await ports.full();
    await full.index?.discardProvisional();
    expect(full.judgement && "modelsUsed" in full.judgement ? (full.judgement as { modelsUsed(): string[] }).modelsUsed() : []).toEqual([]);
    expect(h.editorJudgement).not.toHaveBeenCalled();
    expect(h.filesUnder).not.toHaveBeenCalled();
    expect(h.hostIndex).not.toHaveBeenCalled();
  });

  it("a plan with a changed file (or a removed one) opens them as before", async () => {
    for (const detail of [detailOf(["a.ts"]), detailOf([], ["gone.ts"])]) {
      h.detail = detail;
      h.editorJudgement.mockClear(); h.filesUnder.mockClear(); h.hostIndex.mockClear();
      const ports = build();
      await ports.plan({ force: false });
      await ports.full();
      expect(h.editorJudgement).toHaveBeenCalledTimes(1);
      expect(h.filesUnder).toHaveBeenCalledTimes(1);
      expect(h.hostIndex).toHaveBeenCalled();
    }
  });

  it("opens each on demand when a stale plan's run turns out to need it, and only that one", async () => {
    const full = await (async () => { const p = build(); await p.plan({ force: false }); return p.full(); })();
    await full.judgement!.judge({} as never);
    expect(h.editorJudgement).toHaveBeenCalledTimes(1);
    expect(h.filesUnder).not.toHaveBeenCalled();
    expect(h.hostIndex).not.toHaveBeenCalled();
    full.symbolLookup("a.ts");
    await vi.waitFor(() => expect(h.filesUnder).toHaveBeenCalledTimes(1));
    await full.similar!([], new Map());
    expect(h.hostIndex).toHaveBeenCalled();
  });

  it("hands no judge to a run when none is configured, lazily or not", async () => {
    h.judgeConfigured = false;
    const ports = build();
    await ports.plan({ force: false });
    expect((await ports.full()).judgement).toBeUndefined();
  });
});

describe("regression: the analysis is keyed by the plan's Merkle root", () => {
  it("regression: the job the analyzers run carries the plan's merkleRoot once a plan exists, and none before", async () => {
    h.detail = detailOf(["a.ts"]);
    const ports = build();
    await ports.full(); // no plan yet: no digest
    await h.runner("r1", {});
    expect(h.sharedAnalysis.mock.calls[0]![0]).not.toHaveProperty("treeDigest");

    const planned = build();
    await planned.plan({ force: false });
    await planned.full();
    await h.runner("r1", {});
    expect(h.sharedAnalysis.mock.calls[1]![0]).toMatchObject({ rootId: "r1", treeDigest: "merkle-1" });
  });

  it("regression: a builder that adopts another walk's plan keys the analysis on it and takes the full (non-lazy) path when it has work", async () => {
    const joiner = build();
    joiner.adopt(detailOf(["a.ts"]) as never);
    await joiner.full();
    await h.runner("r1", {});
    expect(h.sharedAnalysis.mock.calls[0]![0]).toMatchObject({ rootId: "r1", treeDigest: "merkle-1" });
    expect(h.editorJudgement).toHaveBeenCalledTimes(1); // the full path opened the judge: not the lazy one
  });
});
