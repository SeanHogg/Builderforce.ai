import { beforeEach, describe, expect, it, vi } from "vitest";

// The bridge's `readSourceAt` dispatch only: every collaborator is a stub, `sourcePort` is the seam asserted on.
const port = vi.hoisted(() => ({
  readSource: vi.fn(async () => ({ startLine: 1, lines: ["today"], truncated: false })),
  readSourceAt: vi.fn(async () => ({ startLine: 2, lines: ["then"], truncated: false })),
  openSource: vi.fn(async () => null),
  rootById: vi.fn((id: string) => (id === "r1" ? { rootId: "r1", title: "root", rootPath: "/repo", folderPath: "/repo", rel: "" } : undefined)),
}));

vi.mock("vscode", () => ({ l10n: { t: (s: string) => s }, workspace: { isTrusted: true, workspaceFolders: [] }, window: {} }));
vi.mock("@seanhogg/builderforce-memory/knowledge", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@seanhogg/builderforce-memory/knowledge")>()),
  factKeyOf: () => undefined,
}));
vi.mock("@builderforce/agent-tools/knowledge", () => ({
  factRightsCache: () => ({}), humanFactBatch: vi.fn(), proposeDomainLayout: vi.fn(), readSystems: vi.fn(),
}));
vi.mock("./knowledgeBaseline", () => ({ knowledgeBaseline: vi.fn() }));
vi.mock("../workspace/openWorkspace", () => ({ openWorkspace: vi.fn() }));
vi.mock("../project/projectState", () => ({ SELECTED_TENANT_KEY: "tenant" }));
vi.mock("./index/hostKnowledgeIndex", () => ({ getHostKnowledgeIndex: vi.fn() }));
vi.mock("./knowledgeProtocol", () => ({ KNOWLEDGE_EVENT: "knowledge.event" }));
vi.mock("./knowledgeFixSession", () => ({ KnowledgeFixSession: class { dispose(): void {} } }));
// `run` times the traced ops (getSchedule / setSchedule) and answers what the op did; `snapshot` is the loadTrace answer's base.
vi.mock("./knowledgeLoadTrace", () => ({
  createLoadTrace: () => ({
    run: async (_op: string, _rootId: unknown, fn: (call: unknown) => Promise<unknown>) => fn({ set: () => undefined }),
    snapshot: () => ({ now: 1, entries: [], inFlight: [] }),
  }),
}));
vi.mock("./knowledgeLastSeen", () => ({ readLastSeen: vi.fn(), workspaceKey: vi.fn(), writeLastSeen: vi.fn() }));
vi.mock("./knowledgeFixesHost", () => ({ vscodeFixPorts: {} }));
vi.mock("./knowledgeHistory", () => ({ rootHistory: vi.fn() }));
vi.mock("./knowledgePinpointHost", () => ({ pinpointRoot: vi.fn() }));
vi.mock("./knowledgeSync", () => ({ retryRootSync: vi.fn(), rootRunTraces: vi.fn(), rootSyncStatus: vi.fn() }));
vi.mock("./knowledgeSourceWatcher", () => ({ KnowledgeSourceWatcher: class { dispose(): void {} } }));
vi.mock("./review/reviewScheduleHost", () => ({ activeReviewSchedule: vi.fn(), scheduleDiagnosticsOf: vi.fn() }));
vi.mock("./knowledgeBridgeTraces", () => ({ BridgeTraces: class { dispose(): void {} } }));
vi.mock("./knowledgeSymbols", () => ({ rootSymbols: vi.fn(), SymbolsGate: class {} }));
vi.mock("./sourcePort", () => ({ openSource: port.openSource, readSource: port.readSource, readSourceAt: port.readSourceAt }));
vi.mock("./knowledgeTryRequestHost", () => ({ tryRequestOf: vi.fn() }));
vi.mock("./knowledgeRoots", () => ({ reviewedRoots: vi.fn(() => []), rootById: port.rootById, rootForPath: vi.fn() }));
vi.mock("./knowledgeReviewSessions", () => ({ KnowledgeReviewSessions: class { dispose(): void {} } }));
vi.mock("./knowledgeExclude", () => ({ excludeFromReview: vi.fn() }));
vi.mock("./knowledgeFs", () => ({ rootIgnoreFile: vi.fn() }));
vi.mock("./knowledgeReplica", () => ({ duringReview: vi.fn(), isRootReviewing: vi.fn() }));
vi.mock("./knowledgeDomains", () => ({ nodeDomainPorts: vi.fn(), organizeDomains: vi.fn(), planDomainMoves: vi.fn(), rootDomainInput: vi.fn(), rootDomainLayout: vi.fn() }));
vi.mock("./knowledgeFixText", () => ({ fixText: {} }));
vi.mock("./knowledgeLive", () => ({ subscribeLiveGraph: vi.fn() }));
vi.mock("./lastBuiltCounts", () => ({ LastBuiltCounts: class {} }));
vi.mock("./visualizerSession", () => ({ visualizerSessions: {} }));
vi.mock("./indexLevels", () => ({ onIndexLevel: vi.fn(), preemptBackground: vi.fn(), requestL3: vi.fn(), withdrawL3Request: vi.fn() }));
vi.mock("./knowledgeNotHere", () => ({ notReviewedHere: vi.fn() }));
vi.mock("./packs/packRoots", () => ({ assertWritable: vi.fn(), packRootGraph: vi.fn(), packScopeRows: vi.fn(() => []), readOnlyPack: vi.fn() }));
vi.mock("./knowledgeService", () => ({
  linkedKnowledgeClient: vi.fn(), linkedProject: vi.fn(), loadGraph: vi.fn(), log: vi.fn(), openRoot: vi.fn(),
  rootKnowledgeFiles: vi.fn(), workspaceFolders: () => [],
}));
vi.mock("./review/reviewRuns", () => ({ getRun: vi.fn(), listRuns: vi.fn() }));
vi.mock("./agentRuns", () => ({ createAgentRuns: vi.fn() }));
vi.mock("./rootLoads", () => ({ beginRootLoad: vi.fn() }));
vi.mock("../localFirst/localFirstStore", () => ({ localBrainApplication: vi.fn() }));
vi.mock("../shared/messageOf", () => ({ messageOf: (e: unknown) => String(e) }));

import { tmpdir } from "node:os";
import { KnowledgeBridge } from "./knowledgeBridge";
import { broadcastUnattendedRun } from "./review/reviewRunBroadcast";
import { activeReviewSchedule, scheduleDiagnosticsOf } from "./review/reviewScheduleHost";
import type { KnowledgeStoredRun } from "./knowledgeProtocol";

const bridge = (): KnowledgeBridge =>
  new KnowledgeBridge({ ctx: { secrets: {}, globalStorageUri: { fsPath: tmpdir() }, extension: { packageJSON: { version: "0" } } } as never, post: vi.fn() });

beforeEach(() => { vi.clearAllMocks(); });

describe("KnowledgeBridge readSourceAt op", () => {
  it("answers from sourcePort.readSourceAt with the root, path, rev and range, never readSource", async () => {
    const answer = await bridge().handle({ op: "readSourceAt", rootId: "r1", path: "src/a.ts", rev: "abc1234", startLine: 2, endLine: 9 });
    expect(answer).toEqual({ startLine: 2, lines: ["then"], truncated: false });
    expect(port.readSourceAt).toHaveBeenCalledWith(expect.objectContaining({ rootId: "r1" }), "src/a.ts", "abc1234", 2, 9);
    expect(port.readSource).not.toHaveBeenCalled();
  });

  it("refuses a root no open folder holds, before any git is reached", async () => {
    await expect(bridge().handle({ op: "readSourceAt", rootId: "nope", path: "a.ts", rev: "abc1234", startLine: 1, endLine: 1 })).rejects.toThrow();
    expect(port.readSourceAt).not.toHaveBeenCalled();
  });

  it("propagates a failed read as a rejection (the view treats null as 'absent then', never a failure)", async () => {
    port.readSourceAt.mockRejectedValueOnce(new Error("git timed out"));
    await expect(bridge().handle({ op: "readSourceAt", rootId: "r1", path: "a.ts", rev: "abc1234", startLine: 1, endLine: 1 })).rejects.toThrow("git timed out");
  });
});

describe("KnowledgeBridge and the schedule's runs", () => {
  const run = { id: "run-1", root: "r1" } as unknown as KnowledgeStoredRun;
  const bridgeWith = (post: (msg: unknown) => void): KnowledgeBridge =>
    new KnowledgeBridge({ ctx: { secrets: {}, globalStorageUri: { fsPath: tmpdir() }, extension: { packageJSON: { version: "0" } } } as never, post });

  it("hears an unattended run while open, and stops hearing it once disposed", () => {
    const post = vi.fn();
    const b = bridgeWith(post);
    broadcastUnattendedRun(run, vi.fn());
    expect(post).toHaveBeenCalledTimes(1);
    b.dispose();
    broadcastUnattendedRun(run, vi.fn());
    expect(post).toHaveBeenCalledTimes(1);
  });

  it("reports a panel that cannot take a record, and still delivers it to the others", () => {
    const boom = new Error("closed panel");
    const bad = vi.fn(() => { throw boom; });
    const good = vi.fn();
    const first = bridgeWith(bad);
    const second = bridgeWith(good);
    const onError = vi.fn();
    broadcastUnattendedRun(run, onError);
    expect(onError).toHaveBeenCalledWith(boom);
    expect(good).toHaveBeenCalledTimes(1);
    first.dispose();
    second.dispose();
  });

  it("getSchedule answers the choice and whether the root has no repository", async () => {
    vi.mocked(activeReviewSchedule).mockReturnValue({ status: () => ({ keep: "commit", noRepository: true }) } as never);
    expect(await bridge().handle({ op: "getSchedule", rootId: "r1" })).toEqual({ keep: "commit", noRepository: true });
    vi.mocked(activeReviewSchedule).mockReturnValue(undefined);
    // The answer for a window with no schedule is no longer the default dressed as a working choice (AE-G075): it says why.
    expect(await bridge().handle({ op: "getSchedule", rootId: "r1" })).toEqual({ keep: "ask", blocked: "not-running", armed: "none" });
  });

  it("regression: getSchedule without a running schedule answers not-running", async () => {
    vi.mocked(activeReviewSchedule).mockReturnValue(undefined);
    expect(await bridge().handle({ op: "getSchedule", rootId: "r1" })).toMatchObject({ blocked: "not-running", armed: "none" });
  });

  it("setSchedule answers the fresh status of the root", async () => {
    const status = { keep: "night", armed: "night", nextAt: 1_700_000_000_000 };
    const set = vi.fn(async () => status);
    vi.mocked(activeReviewSchedule).mockReturnValue({ set } as never);
    expect(await bridge().handle({ op: "setSchedule", rootId: "r1", keep: "night" })).toEqual(status);
    expect(set).toHaveBeenCalledWith("r1", "night");
  });

  // regression: a report with no host journal and no schedule state left "the radios don't work" undiagnosable.
  it("regression: loadTrace carries the host journal and the viewed root's schedule diagnostics", async () => {
    const { journal, clearJournal } = await import("./knowledgeJournal");
    clearJournal();
    journal("analysis", { rootId: "r1", outcome: "ran" });
    vi.mocked(scheduleDiagnosticsOf).mockReturnValue({ active: false });
    const answer = (await bridge().handle({ op: "loadTrace" })) as { journal: string[]; schedule: unknown };
    expect(answer.journal).toHaveLength(1);
    expect(answer.journal[0]).toContain("analysis: rootId=r1 outcome=ran");
    expect(answer.schedule).toEqual({ active: false });
  });

  it("getSchedule and setSchedule run through the load trace (their timing and errors reach the host lines)", async () => {
    vi.mocked(activeReviewSchedule).mockReturnValue(undefined);
    await expect(bridge().handle({ op: "setSchedule", rootId: "r1", keep: "commit" })).rejects.toThrow("Scheduled reviews are not running in this window.");
  });
});
