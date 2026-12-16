/**
 * The workspace surface's dispatch of the run verbs: a turn the composer routed to a local ACP agent goes to the local-agent runner,
 * every other turn to the Brain run host, and Stop / confirm / Auto fall through to the run host for a chat the runner does not own.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

const executeCommand = vi.hoisted(() => vi.fn());
const refresh = vi.hoisted(() => vi.fn());

vi.mock("vscode", () => ({
  window: { onDidChangeActiveColorTheme: () => ({ dispose() {} }), showWarningMessage: vi.fn() },
  commands: { executeCommand },
  l10n: { t: (s: string) => s },
  EventEmitter: class {
    event = (): { dispose(): void } => ({ dispose() {} });
    fire(): void {}
    dispose(): void {}
  },
}));
vi.mock("../agents/localAgentServices", () => ({ localAgentServices: () => ({ registry: { refresh } }) }));
vi.mock("../bfApi", () => ({ getCurrentUserId: vi.fn() }));
vi.mock("../gateway/gateway", () => ({ getWebBaseUrl: () => "https://web" }));
vi.mock("../memory/personalityLimbic", () => ({ turnLimbicBlock: vi.fn() }));
vi.mock("../chat/chatDeletion", () => ({ confirmChatDelete: vi.fn() }));
vi.mock("../context/editorContext", () => ({ getEditorContext: vi.fn(), watchEditorContext: () => ({ dispose() {} }) }));
vi.mock("../git/gitChanges", () => ({ detectPendingChanges: vi.fn(), detectPendingDiff: vi.fn(), watchPendingChanges: () => ({ dispose() {} }) }));
vi.mock("../models/modelState", () => ({ setSelectedModel: vi.fn(), setSelectedModelPool: vi.fn() }));
vi.mock("../panels/pageEngineBridge", () => ({ hostPageEngines: { attach: () => () => undefined } }));
vi.mock("../panels/canvasHostActions", () => ({ captureFromEditor: vi.fn(), navigateFromCanvas: vi.fn(), openCapturedFile: vi.fn() }));
vi.mock("../workspace/workspaceInit", () => ({ buildWorkspaceInit: vi.fn() }));
vi.mock("../context/contextPicker", () => ({ pickWorkspaceContext: vi.fn() }));
vi.mock("../tools/localFetchProxy", () => ({
  LocalFetchProxy: class {
    dispose(): void {}
    fetch(): void {}
    abort(): void {}
  },
}));
vi.mock("../panels/webviewHostBridge", () => ({ postToWebview: vi.fn(), respondToWebview: vi.fn() }));
vi.mock("../host/hostIngress", () => ({ hostAttachmentIngress: () => ({ withInlined: (text: string) => text }) }));

import { WorkspaceSurface, configureWorkspaceSurfaces } from "./workspaceSurface";

function wire(localOwns: boolean) {
  const runHost = { start: vi.fn(async () => undefined), stop: vi.fn(), pause: vi.fn(), resume: vi.fn(), confirm: vi.fn(), setAutoApprove: vi.fn(), steer: vi.fn(), steerTurns: vi.fn() };
  const localAgentRuns = {
    owns: vi.fn(() => localOwns),
    steer: vi.fn(),
    start: vi.fn(async () => undefined),
    stop: vi.fn(() => localOwns),
    confirm: vi.fn(() => localOwns),
    setAutoApprove: vi.fn(() => localOwns),
  };
  configureWorkspaceSurfaces({ runHost: runHost as never, localAgentRuns });
  const surface = new WorkspaceSurface({ secrets: {} } as never, { webview: {}, owner: {} } as never, {} as never, "chat");
  return { surface, runHost, localAgentRuns };
}

const RUN = { chatId: 4, systemPrompt: "", autoApprove: false, evermind: false };

beforeEach(() => vi.clearAllMocks());

describe("WorkspaceSurface run dispatch", () => {
  it("regression: run.start without localAgent still goes to runHost.start", async () => {
    const { surface, runHost, localAgentRuns } = wire(false);
    await surface.handle({ type: "run.start", run: RUN } as never);
    expect(runHost.start).toHaveBeenCalledWith(RUN);
    expect(localAgentRuns.start).not.toHaveBeenCalled();
    surface.dispose();
  });

  it("hands a run.start that names a local agent to the local-agent runner", async () => {
    const { surface, runHost, localAgentRuns } = wire(false);
    const run = { ...RUN, localAgent: "claude-code" };
    await surface.handle({ type: "run.start", run } as never);
    expect(runHost.start).toHaveBeenCalledWith(run);
    expect(localAgentRuns.start).not.toHaveBeenCalled();
    surface.dispose();
  });

  it("sends Stop, confirm and Auto to the runner first, and to the run host only when the runner does not own the chat", async () => {
    const own = wire(true);
    await own.surface.handle({ type: "run.stop", chatId: 4 } as never);
    await own.surface.handle({ type: "run.confirm", chatId: 4, ok: true } as never);
    await own.surface.handle({ type: "run.autoApprove", chatId: 4, on: true } as never);
    expect(own.localAgentRuns.stop).toHaveBeenCalledWith(4);
    expect(own.localAgentRuns.confirm).toHaveBeenCalledWith(4, true);
    expect(own.localAgentRuns.setAutoApprove).toHaveBeenCalledWith(4, true);
    expect(own.runHost.stop).toHaveBeenCalledWith(4);
    expect(own.runHost.confirm).not.toHaveBeenCalled();
    // The Auto switch is the whole tree's: the run host still hears it (Brain sub-agents in a local-agent chat's tree).
    expect(own.runHost.setAutoApprove).toHaveBeenCalledWith(4, true);
    own.surface.dispose();

    const other = wire(false);
    await other.surface.handle({ type: "run.stop", chatId: 5 } as never);
    await other.surface.handle({ type: "run.confirm", chatId: 5, ok: false } as never);
    await other.surface.handle({ type: "run.autoApprove", chatId: 5, on: false } as never);
    expect(other.runHost.stop).toHaveBeenCalledWith(5);
    expect(other.runHost.confirm).toHaveBeenCalledWith(5, false);
    expect(other.runHost.setAutoApprove).toHaveBeenCalledWith(5, false);
    other.surface.dispose();
  });

  it("queues a steer for a local-agent chat on the runner and never gives it to the run host", async () => {
    const { surface, runHost, localAgentRuns } = wire(true);
    await surface.handle({ type: "run.steer", chatId: 4, text: "also tests" } as never);
    await surface.handle({ type: "run.steer", chatId: 4, turns: [{ text: "a", eventKey: "1" }, { text: "b", eventKey: "2" }] } as never);
    expect(localAgentRuns.steer.mock.calls).toEqual([[4, "also tests"], [4, "a\n\nb"]]);
    expect(runHost.steer).not.toHaveBeenCalled();
    expect(runHost.steerTurns).not.toHaveBeenCalled();
    surface.dispose();
  });

  it("regression: a steer for a chat that is not a local-agent run still goes to runHost.steer", async () => {
    const { surface, runHost, localAgentRuns } = wire(false);
    await surface.handle({ type: "run.steer", chatId: 5, text: "go left" } as never);
    expect(runHost.steer).toHaveBeenCalledWith(5, "go left", undefined);
    expect(localAgentRuns.steer).not.toHaveBeenCalled();
    surface.dispose();
  });

  it("regression: run.pause from the webview routes to the Brain run host: pause holds the run, paused false resumes it (AE-G103)", async () => {
    const { surface, runHost, localAgentRuns } = wire(false);
    await surface.handle({ type: "run.pause", chatId: 4, paused: true } as never);
    expect(runHost.pause).toHaveBeenCalledWith(4);
    await surface.handle({ type: "run.pause", chatId: 4, paused: false } as never);
    expect(runHost.resume).toHaveBeenCalledWith(4);
    await surface.handle({ type: "run.pause", chatId: "x", paused: true } as never);
    expect(runHost.pause).toHaveBeenCalledTimes(1);
    expect(localAgentRuns.stop).not.toHaveBeenCalled();
    surface.dispose();
  });

  it("opens the settings at the local-agents setting for localAgents.manage, and re-detects for localAgents.refresh", async () => {
    const { surface } = wire(false);
    await surface.handle({ type: "localAgents.manage" } as never);
    expect(executeCommand).toHaveBeenCalledWith("workbench.action.openSettings", "builderforce.agents.acp");
    await surface.handle({ type: "localAgents.refresh" } as never);
    expect(refresh).toHaveBeenCalledOnce();
    surface.dispose();
  });
});
