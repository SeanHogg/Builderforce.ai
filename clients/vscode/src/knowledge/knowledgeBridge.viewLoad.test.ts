import { beforeEach, describe, expect, it, vi } from "vitest";

// The bridge's `load` and `lastSeen` dispatch (AE-G077): the ordinary view load is built in the graph worker and forwarded, so the host's
// heap gate guards only the load the HOST builds (a pack's). Every collaborator is a stub; the seams asserted on are the forwarded
// load, the last-seen read, and the heap gate.
const seams = vi.hoisted(() => ({
  loadForwarded: vi.fn(),
  readLastSeenForwarded: vi.fn(),
  gate: vi.fn(async (_op: string) => undefined),
  packRootGraph: vi.fn(async () => ({ scope: { rootId: "pack1", digest: "pd" }, nodes: [], edges: [], findings: [], stats: { sources: 0, nodes: 0, edges: 0, stale: 0, truncated: false } })),
  readOnlyPack: vi.fn((id: string) => (id === "pack1" ? { id: "pack1" } : undefined)),
  rights: { loaded: vi.fn(), invalidate: vi.fn() },
  seen: { target: vi.fn((scopes: unknown[]) => ({ storageDir: "/s", key: "k", scopes })), note: vi.fn(), noteWorkerWrite: vi.fn(), logTail: vi.fn(async () => []) },
  notHere: vi.fn(async () => ({ notReviewedHere: true })),
}));

vi.mock("vscode", () => ({ l10n: { t: (s: string) => s }, workspace: { isTrusted: true, workspaceFolders: [] }, window: {} }));
vi.mock("@seanhogg/builderforce-memory/knowledge", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@seanhogg/builderforce-memory/knowledge")>()),
  factKeyOf: () => undefined,
}));
vi.mock("@builderforce/agent-tools/knowledge", () => ({
  factRightsCache: () => seams.rights, humanFactBatch: vi.fn(), proposeDomainLayout: vi.fn(), readSystems: vi.fn(), graphCounts: vi.fn(),
}));
vi.mock("./hostMemoryLow", () => ({ assertHostMemoryResampled: seams.gate }));
vi.mock("./knowledgeViewLoad", () => ({ loadForwarded: seams.loadForwarded, readLastSeenForwarded: seams.readLastSeenForwarded }));
vi.mock("./knowledgeLastSeenHost", () => ({
  KnowledgeLastSeenHost: class { target = seams.seen.target; note = seams.seen.note; noteWorkerWrite = seams.seen.noteWorkerWrite; logTail = seams.seen.logTail; },
}));
vi.mock("./knowledgeScopeRows", () => ({
  baselineOf: vi.fn(), isGraph: (x: unknown) => !!x && typeof x === "object" && "nodes" in x, scopeRows: vi.fn(async () => []), targetRows: vi.fn(), workspaceRoots: vi.fn(() => []),
}));
vi.mock("../workspace/openWorkspace", () => ({ openWorkspace: vi.fn() }));
vi.mock("../project/projectState", () => ({ SELECTED_TENANT_KEY: "tenant" }));
vi.mock("./index/hostKnowledgeIndex", () => ({ getHostKnowledgeIndex: vi.fn() }));
vi.mock("./knowledgeProtocol", () => ({ KNOWLEDGE_EVENT: "knowledge.event", KNOWLEDGE_SOURCES: "knowledge.sources" }));
vi.mock("./knowledgeFixSession", () => ({ KnowledgeFixSession: class { dispose(): void {} } }));
vi.mock("./knowledgeLoadTrace", () => ({
  createLoadTrace: () => ({
    run: async (_op: string, _rootId: unknown, fn: (call: unknown) => Promise<unknown>) => fn({ set: () => undefined, timer: { phase: (_n: string, f: () => unknown) => f() } }),
    snapshot: () => ({ now: 1, entries: [], inFlight: [] }),
  }),
}));
vi.mock("./knowledgeLastSeen", () => ({ workspaceKey: vi.fn() }));
vi.mock("./knowledgeFixesHost", () => ({ vscodeFixPorts: {} }));
vi.mock("./knowledgeHistory", () => ({ rootHistory: vi.fn() }));
vi.mock("./knowledgePinpointHost", () => ({ pinpointRoot: vi.fn() }));
vi.mock("./knowledgeSync", () => ({ retryRootSync: vi.fn(), rootRunTraces: vi.fn(), rootSyncStatus: vi.fn() }));
vi.mock("./knowledgeSourceWatcher", () => ({ KnowledgeSourceWatcher: class { dispose(): void {} } }));
vi.mock("./review/reviewScheduleHost", () => ({ activeReviewSchedule: vi.fn(), scheduleDiagnosticsOf: vi.fn() }));
vi.mock("./knowledgeBridgeTraces", () => ({ BridgeTraces: class { dispose(): void {} } }));
vi.mock("./knowledgeSymbols", () => ({ rootSymbols: vi.fn(), SymbolsGate: class {} }));
vi.mock("./sourcePort", () => ({ openSource: vi.fn(), readSource: vi.fn(), readSourceAt: vi.fn() }));
vi.mock("./knowledgeTryRequestHost", () => ({ tryRequestOf: vi.fn() }));
vi.mock("./knowledgeRoots", () => ({
  reviewedRoots: vi.fn(() => []), rootForPath: vi.fn(),
  rootById: (id: string) => (id === "r1" ? { rootId: "r1", title: "root", rootPath: "/repo", folderPath: "/repo", rel: "" } : undefined),
}));
vi.mock("./knowledgeReviewSessions", () => ({ KnowledgeReviewSessions: class { dispose(): void {} } }));
vi.mock("./knowledgeExclude", () => ({ excludeFromReview: vi.fn() }));
vi.mock("./knowledgeFs", () => ({ rootIgnoreFile: vi.fn() }));
vi.mock("./knowledgeReplica", () => ({ duringReview: vi.fn(), isRootReviewing: vi.fn() }));
vi.mock("./knowledgeDomains", () => ({ nodeDomainPorts: vi.fn(), organizeDomains: vi.fn(), planDomainMoves: vi.fn(), rootDomainInput: vi.fn(), rootDomainLayout: vi.fn() }));
vi.mock("./knowledgeFixText", () => ({ fixText: {} }));
vi.mock("./knowledgeLive", () => ({ subscribeLiveGraph: vi.fn() }));
vi.mock("./visualizerSession", () => ({ visualizerSessions: {} }));
vi.mock("./indexLevels", () => ({ onIndexLevel: vi.fn(), preemptBackground: vi.fn(), requestL3: vi.fn(), withdrawL3Request: vi.fn() }));
vi.mock("./knowledgeNotHere", () => ({ notReviewedHere: seams.notHere }));
vi.mock("./packs/packRoots", () => ({ assertWritable: vi.fn(), packRootGraph: seams.packRootGraph, packScopeRows: vi.fn(() => []), readOnlyPack: seams.readOnlyPack }));
vi.mock("./knowledgeService", () => ({
  linkedKnowledgeClient: vi.fn(), linkedProject: vi.fn(), loadGraph: vi.fn(), log: vi.fn(), openRoot: vi.fn(), rootKnowledgeFiles: vi.fn(), workspaceFolders: () => [],
}));
vi.mock("./review/reviewRuns", () => ({ getRun: vi.fn(), listRuns: vi.fn() }));
vi.mock("./agentRuns", () => ({ createAgentRuns: vi.fn() }));
vi.mock("./rootLoads", () => ({ beginRootLoad: vi.fn(() => ({ signal: new AbortController().signal, end: vi.fn() })) }));
vi.mock("../localFirst/localFirstStore", () => ({ localBrainApplication: vi.fn() }));

import { tmpdir } from "node:os";
import { KnowledgeBridge } from "./knowledgeBridge";

const post = vi.fn();
const postAwaited = vi.fn(async () => true);
const bridge = (): KnowledgeBridge =>
  new KnowledgeBridge({
    ctx: { secrets: {}, workspaceState: {}, globalState: { get: () => undefined }, globalStorageUri: { fsPath: tmpdir() }, extension: { packageJSON: { version: "0" } } } as never,
    post, postAwaited,
  });

const graphAnswer = { kind: "graph", reply: { forwardedGraph: { loadId: "graph-1", head: { nodes: [] }, version: "v1", parts: { nodes: 2 } } }, summary: { digest: "dg", nodes: 2, edges: 1, sources: 2, truncated: false, counts: { files: 2 } } };

beforeEach(() => { vi.clearAllMocks(); seams.loadForwarded.mockResolvedValue(graphAnswer); });

describe("KnowledgeBridge forwarded view load", () => {
  it("answers a load with the worker's head, parts and version, never the graph, and tells the worker where to write the last-seen file", async () => {
    const answer = await bridge().handle({ op: "load", rootId: "r1", loadId: "graph-1", knownVersion: "v0" });
    expect(answer).toBe(graphAnswer.reply);
    const [host, call] = seams.loadForwarded.mock.calls[0]!;
    expect(call).toMatchObject({ rootId: "r1", loadId: "graph-1", knownVersion: "v0", lastSeen: { storageDir: "/s", key: "k" } });
    expect(typeof call.onLastSeen).toBe("function");
    // The parts go out through the awaited post: the worker waits for the webview to take each one.
    host.post({ frame: 1 });
    expect(postAwaited).toHaveBeenCalledWith({ frame: 1 });
    expect(seams.rights.loaded).toHaveBeenCalledWith("r1", "dg");
  });

  it("a focus load is a partial picture: it does not write the last-seen file", async () => {
    await bridge().handle({ op: "load", rootId: "r1", loadId: "graph-2", focus: ["src:r1::a.ts"] });
    expect(seams.loadForwarded.mock.calls[0]![1]).not.toHaveProperty("lastSeen");
  });

  it("the worker's last-seen outcome reaches the log, after the load answered", async () => {
    await bridge().handle({ op: "load", rootId: "r1", loadId: "graph-1" });
    const report = { outcome: "written", bytes: 10, ms: 2 };
    seams.loadForwarded.mock.calls[0]![1].onLastSeen(report);
    expect(seams.seen.noteWorkerWrite).toHaveBeenCalledWith("r1", report);
  });

  it("regression: a reopen on the version the view holds is answered `unchanged`, with no graph reply and no rights read", async () => {
    seams.loadForwarded.mockResolvedValue({ kind: "unchanged", reply: { unchanged: { version: "v1" } } });
    expect(await bridge().handle({ op: "load", rootId: "r1", loadId: "graph-3", knownVersion: "v1" })).toEqual({ unchanged: { version: "v1" } });
    expect(seams.rights.loaded).not.toHaveBeenCalled();
  });

  it("a root this machine holds no review of is answered 'not reviewed here'", async () => {
    seams.loadForwarded.mockResolvedValue({ kind: "none" });
    expect(await bridge().handle({ op: "load", rootId: "r1", loadId: "graph-4" })).toEqual({ notReviewedHere: true });
  });

  it("a load that names no loadId is refused: the host never assembles a whole graph for the view", async () => {
    await expect(bridge().handle({ op: "load", rootId: "r1" })).rejects.toThrow(/loadId/);
    expect(seams.loadForwarded).not.toHaveBeenCalled();
  });
});

describe("KnowledgeBridge heap gate (AE-G077 Phase 1)", () => {
  it("regression: the ordinary view load is NOT gated (it builds in the worker), so the view opens on a host idle above budget", async () => {
    await bridge().handle({ op: "load", rootId: "r1", loadId: "graph-5" });
    expect(seams.gate).not.toHaveBeenCalled();
    expect(seams.loadForwarded).toHaveBeenCalledTimes(1);
  });

  it("a pack's load, which the HOST builds, is gated first", async () => {
    await bridge().handle({ op: "load", rootId: "pack1", loadId: "graph-6" });
    expect(seams.gate).toHaveBeenCalledWith("pack.load");
    expect(seams.packRootGraph).toHaveBeenCalledTimes(1);
    expect(seams.loadForwarded).not.toHaveBeenCalled();
  });

  it("a refused pack load builds nothing", async () => {
    seams.gate.mockRejectedValueOnce(new Error("host_memory_low"));
    await expect(bridge().handle({ op: "load", rootId: "pack1", loadId: "graph-7" })).rejects.toThrow("host_memory_low");
    expect(seams.packRootGraph).not.toHaveBeenCalled();
  });
});

describe("KnowledgeBridge forwarded last-seen read", () => {
  it("answers the worker's head, parts and scopes, and says nothing of the graph", async () => {
    const reply = { forwardedLastSeen: { loadId: "seen-1", scopes: [], rootId: "r1", head: { nodes: [] }, parts: { nodes: 1 } } };
    seams.readLastSeenForwarded.mockResolvedValue({ kind: "seen", reply, summary: { seen: { rootId: "r1", scopes: [] }, counts: {}, nodes: 1, edges: 0, sources: 1, truncated: false, digest: "d" } });
    expect(await bridge().handle({ op: "lastSeen", loadId: "seen-1" })).toBe(reply);
    expect(seams.readLastSeenForwarded).toHaveBeenCalledWith(expect.anything(), { storageDir: "/s", key: "k", loadId: "seen-1" }, expect.anything());
  });

  it("a miss answers null and says why in the rolling log", async () => {
    seams.readLastSeenForwarded.mockResolvedValue({ kind: "miss", reason: "no file" });
    expect(await bridge().handle({ op: "lastSeen", loadId: "seen-2" })).toBeNull();
    expect(seams.seen.note).toHaveBeenCalledWith("lastSeen", expect.stringContaining("no file"));
  });

  it("a read that names no loadId is refused", async () => {
    await expect(bridge().handle({ op: "lastSeen" })).rejects.toThrow(/loadId/);
    expect(seams.readLastSeenForwarded).not.toHaveBeenCalled();
  });
});
