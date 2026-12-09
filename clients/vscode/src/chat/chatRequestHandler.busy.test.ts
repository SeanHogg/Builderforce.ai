/**
 * The native participant refuses a turn while the chat already has a run in flight - BEFORE it
 * builds the tool catalog, reads the workspace or saves a user row. The check reads the Brain chat
 * id the handler resolved earlier in the same turn; reading `runChatId` (declared further down)
 * threw a ReferenceError on EVERY turn. These drive the real handler up to that line.
 */

import { beforeEach, describe, expect, it, vi } from "vitest";

const isRunning = vi.hoisted(() => vi.fn((_chatId?: unknown) => false));
const createChat = vi.hoisted(() => vi.fn(async () => ({ id: 77 })));
const reachedRun = new Error("reached the host run");
const scan = vi.hoisted(() => vi.fn(async (_line: string) => ({
  handled: true, reply: { kind: "text", tone: "info", lines: ["ESLint findings: 0"] },
})));
vi.mock("../composerCommands/host", () => ({ composerCommandHost: () => ({ handle: scan }) }));

vi.mock("vscode", () => ({
  l10n: { t: (message: string) => message },
  workspace: { workspaceFolders: [{ uri: { fsPath: "/workspace" } }], getConfiguration: () => ({ get: () => undefined }) },
  ChatRequestTurn: class {},
  ChatResponseTurn: class {},
  MarkdownString: class { appendText(text: string) { return { value: text }; } },
}));
vi.mock("@seanhogg/builderforce-brain-embedded", () => ({ isRunning, runAbortSignal: vi.fn(), withRunUsage: vi.fn() }));
// run-guards' delegatedChanges builds its DELEGATION_TOOLS set from these at module load.
vi.mock("@builderforce/agent-tools", () => ({
  RunKnowledgeRecorder: class {},
  SPAWN_AGENTS_TOOL: "spawn_agents",
  SUBAGENT_CONTROL_TOOL_NAMES: { wait: "wait_agents", message: "message_agent", stop: "stop_agent" },
}));

vi.mock("../gateway/gateway", () => ({ SECRET_KEY: "secret", getLocalModelsConfig: vi.fn() }));
vi.mock("../models/modelRouting", () => ({
  resolveModelRoute: async () => ({}),
  routeNeedsLocalModel: () => false,
  routeNeedsSpecificModel: () => false,
  routeRequiresSignIn: () => false,
  routeStream: vi.fn(),
}));
vi.mock("../bfApi", () => ({ getCurrentUserId: async () => null, fetchRunContextSection: async () => "", projectEvermindHooks: vi.fn() }));
vi.mock("../memory/personalityLimbic", () => ({ turnLimbicBlock: async () => "" }));
vi.mock("../context/editorContext", () => ({ getEditorContextLive: async () => ({}) }));
vi.mock("../project/projectState", () => ({ getSelectedProject: () => null }));
vi.mock("../platform/permissionMode", () => ({ permissionMode: () => "acceptEdits" }));
vi.mock("../localFirst/localFirstStore", () => ({
  localBrainApplication: () => ({
    persistence: { getChat: vi.fn(), createChat },
    identity: { bind: async () => undefined, clientIdFor: async () => "client-1" },
    usage: {},
  }),
}));
vi.mock("../memory/grounding", () => ({ getGroundingWithHistory: async () => "" }));
vi.mock("../platform/policyGates", () => ({ PolicyGatesUnavailableError: class extends Error {}, resolveRunPolicyGates: async () => [] }));
vi.mock("./participantRun", () => ({ runViaHost: async () => { throw reachedRun; } }));
vi.mock("../run/installRunRecovery", () => ({ installRunRecovery: () => ({ recovered: Promise.resolve([]), safeToResume: () => false }) }));
vi.mock("../host/hostLog", () => ({ hostLog: vi.fn() }));
vi.mock("../brain/brainRunHost", () => ({ OWNER_NAME: "owner" }));
vi.mock("./chatReferences", () => ({ referencesTurnBlock: async () => "", workspaceReferenceReader: () => ({}) }));
vi.mock("../host/hostIngress", () => ({ hostIngressDeps: () => ({}), routeMentionBudget: () => 0 }));
vi.mock("../contextPack/preSearchSource", () => ({ whereDefinedOnce: vi.fn() }));
vi.mock("../contextPack/deadline", () => ({ CONTEXT_PACK_DEADLINE_MS: 1 }));
vi.mock("../run/editorRunEnd", () => ({}));
vi.mock("../run/editorRunSettings", () => ({}));
vi.mock("../models/noLocalModelPrompt", () => ({}));
vi.mock("../platform/upgradeAction", () => ({}));
vi.mock("../hooks/editorDirectives", () => ({}));
vi.mock("../memory/memoryStaleness", () => ({}));
vi.mock("../run/runSetupPorts", () => ({}));

import { createBuilderForceHandler } from "./chatRequestHandler";

function turn(runHost?: { isBusy: (chatId: number) => boolean; childControls?: () => undefined }) {
  const markdown = vi.fn();
  const handler = createBuilderForceHandler({ secrets: { get: async () => "key" } } as never, runHost as never);
  const run = (prompt = "hello") => handler(
    { prompt } as never,
    { history: [] } as never,
    { markdown, button: vi.fn() } as never,
    { isCancellationRequested: false, onCancellationRequested: () => ({ dispose() {} }) } as never,
  );
  return { markdown, run };
}

beforeEach(() => {
  isRunning.mockReset().mockReturnValue(false);
  createChat.mockClear();
});

describe("the participant's busy check", () => {
  it.each(["/scan", "/scan-fix"])("routes %s to the workspace command before creating a model chat", async (command) => {
    const { run, markdown } = turn();
    await run(command);
    expect(scan).toHaveBeenCalledWith(command);
    expect(markdown).toHaveBeenCalledWith({ value: "ESLint findings: 0" });
    expect(createChat).not.toHaveBeenCalled();
  });
  it("refuses a turn while the chat has a run in the store, naming the chat it resolved", async () => {
    isRunning.mockImplementation((chatId: unknown) => chatId === 77);
    const { markdown, run } = turn();

    const result = await run();

    expect(markdown).toHaveBeenCalledWith(expect.stringContaining("still working on this chat"));
    expect(result).toEqual({ metadata: { brainChatId: 77 } });
  });

  it("refuses a turn while the run host holds the chat (a participant run, a panel run)", async () => {
    const busy = vi.fn((chatId: number) => chatId === 77);
    const { markdown, run } = turn({ isBusy: busy, childControls: () => undefined });

    await expect(run()).resolves.toEqual({ metadata: { brainChatId: 77 } });

    expect(busy).toHaveBeenCalledWith(77);
    expect(markdown).toHaveBeenCalledWith(expect.stringContaining("still working on this chat"));
  });

  it("lets an idle chat through to the host run", async () => {
    const { markdown, run } = turn({ isBusy: () => false, childControls: () => undefined });

    await expect(run()).rejects.toBe(reachedRun);

    expect(markdown).not.toHaveBeenCalled();
  });
});
