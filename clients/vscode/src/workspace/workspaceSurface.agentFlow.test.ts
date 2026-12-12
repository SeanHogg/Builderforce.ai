/**
 * The composer Agents menu's `agentFlow.set`: the surface hands the policy to the ONE writer (`writeAgentFlow`) and never throws on a failed save.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

const executeCommand = vi.hoisted(() => vi.fn());
const refresh = vi.hoisted(() => vi.fn());
const writeAgentFlow = vi.hoisted(() => vi.fn(async (_p: unknown) => undefined));
const logLine = vi.hoisted(() => vi.fn());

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
vi.mock("../agents/agentFlowSettings", () => ({ writeAgentFlow }));
vi.mock("../diagnostics/errorReporter", () => ({ logLine }));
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

function make() {
  configureWorkspaceSurfaces({ runHost: {} as never, localAgentRuns: {} as never });
  return new WorkspaceSurface({ secrets: {} } as never, { webview: {}, owner: {} } as never, {} as never, "chat");
}

beforeEach(() => vi.clearAllMocks());

describe("WorkspaceSurface agentFlow.set", () => {
  it("writes the posted policy through the one writer", async () => {
    const surface = make();
    const policy = { mode: "manual", disabled: [], executor: "codex" };
    await surface.handle({ type: "agentFlow.set", policy } as never);
    expect(writeAgentFlow).toHaveBeenCalledWith(policy);
    surface.dispose();
  });

  it("regression: a failed save is logged, never thrown into the bridge", async () => {
    writeAgentFlow.mockRejectedValueOnce(new Error("read-only settings"));
    const surface = make();
    await surface.handle({ type: "agentFlow.set", policy: {} } as never);
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(logLine).toHaveBeenCalledWith(expect.stringContaining("read-only settings"));
    surface.dispose();
  });
});
