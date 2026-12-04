/**
 * AE-G077 Phase 2 call site: the L3 gate's idle hook (`sweepFacts`) sweeps the fact graph and then the folder's extract cache
 * (`idleCollectExtracted`) with the last plan's content hashes and a gate that is busy while a review of the root runs.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  idle: vi.fn(async (..._args: unknown[]) => undefined),
  reviewing: false,
  factSweep: vi.fn(async () => 3),
}));

vi.mock("vscode", () => ({}));
vi.mock("@builderforce/agent-tools/knowledge", () => ({
  createReviewRecorder: () => ({}),
  knownKeysCache: () => ({ invalidate: () => undefined }),
  markFilesEditedDetailed: vi.fn(),
  reviewPacks: vi.fn(),
}));
vi.mock("@builderforce/agent-tools/node-git-history", () => ({ recentCommits: vi.fn() }));
vi.mock("@builderforce/agent-tools/prefetch", () => ({ readPartitions: vi.fn() }));
vi.mock("@builderforce/agent-tools/node-knowledge-store", () => ({ sqliteCandidateRows: () => ({}), sqliteFactStore: () => ({}) }));
vi.mock("@seanhogg/builderforce-memory/knowledge", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@seanhogg/builderforce-memory/knowledge")>()),
  ignoreSourcesOf: () => [],
}));
vi.mock("../tools/localCapabilities", () => ({ buildLocalCapabilityProvider: () => ({}) }));
vi.mock("../workspace/workspaceSymbols", () => ({ symbolGrammarOptions: () => ({}) }));
vi.mock("./activeRuns", () => ({ anyRunActive: () => false }));
vi.mock("./l3Persist", () => ({ l3StateOf: vi.fn() }));
vi.mock("./l3SharedAnalysis", () => ({ holdFreshAnalysis: vi.fn() }));
vi.mock("./factIndex", () => ({
  FactIndex: class { restore = async () => true; sweep = mocks.factSweep; },
}));
vi.mock("./factFindings", () => ({ registerFactIndex: () => () => undefined }));
vi.mock("./factGraphStore", () => ({ FactGraphStore: class {} }));
vi.mock("./folderKnowledge", () => ({ folderKnowledge: () => ({ persistence: {} }) }));
vi.mock("./extractedSweep", () => ({ idleCollectExtracted: (...args: unknown[]) => mocks.idle(...args) }));
vi.mock("./review/extractPoolHost", () => ({ extractFactsJob: vi.fn(), factsJobWidth: 1 }));
vi.mock("./rootModules", () => ({ rootModules: vi.fn() }));
vi.mock("./indexBudget", () => ({ LIVE_IDLE_WAIT_MS: 0 }));
vi.mock("./indexReconcile", () => ({
  listedPaths: () => [],
  listingFilter: () => () => true,
  planIndex: async (run: () => Promise<unknown>) => ({ detail: await run() }),
}));
vi.mock("./knowledgeFs", () => ({ vscodeKnowledgeFs: () => ({}) }));
vi.mock("../diagnostics/heapCost", () => ({ withHeapCost: (_n: string, f: () => unknown) => f() }));
vi.mock("./knowledgeReplica", () => ({ isReviewingUnder: () => mocks.reviewing }));
vi.mock("./knowledgeSyncStatus", () => ({ reviewRecords: {} }));
vi.mock("./knowledgeRoots", () => ({ rootById: vi.fn() }));
vi.mock("./knowledgeService", () => ({
  log: vi.fn(),
  onKnowledgeChanged: () => () => undefined,
  workspaceFolders: () => [],
  openRoot: () => ({ source: { skippedFolders: () => [], read: vi.fn() }, store: {}, manifest: {}, migrated: Promise.resolve() }),
  reviewRoot: () => ({
    backgroundPlan: async () => ({ files: [{ path: "a.ts", hash: "ha" }, { path: "b.ts", hash: "hb" }], changed: [] }),
  }),
}));

import { hostIndexPorts } from "./indexHostPorts";

const root = { rootId: "root-1", folderPath: "/w", rootPath: "/w", title: "w" } as never;

beforeEach(() => {
  mocks.idle.mockClear();
  mocks.factSweep.mockClear();
  mocks.reviewing = false;
});

describe("hostIndexPorts sweepFacts", () => {
  it("regression: sweeps the fact graph, then collects the extract cache with the last plan's hashes, and returns the fact count", async () => {
    const ports = hostIndexPorts({} as never, root);
    await ports.plan();
    expect(await ports.sweepFacts!()).toBe(3);
    expect(mocks.factSweep).toHaveBeenCalledTimes(1);
    expect(mocks.idle).toHaveBeenCalledTimes(1);
    const deps = mocks.idle.mock.calls[0]![0] as { folderPath: string; listed: string[]; busy: () => boolean };
    expect(deps.folderPath).toBe("/w");
    expect(deps.listed).toEqual(["ha", "hb"]);
    ports.dispose();
  });

  it("before any plan the extract sweep lists nothing, and its busy gate follows the root's review", async () => {
    const ports = hostIndexPorts({} as never, root);
    await ports.sweepFacts!();
    const deps = mocks.idle.mock.calls[0]![0] as { listed: string[]; busy: () => boolean };
    expect(deps.listed).toEqual([]);
    expect(deps.busy()).toBe(false);
    mocks.reviewing = true;
    expect(deps.busy()).toBe(true);
    ports.dispose();
  });
});
