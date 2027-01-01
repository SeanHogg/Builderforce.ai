import type { ExtensionContext } from "vscode";
import { expect, it, vi } from "vitest";
import { SHARED_HOST_MESSAGES } from "./bridgeProtocol";
import { ModelStudioPanel } from "./modelStudioPanel";

type Receive = (message: { type: string; id: string; summary?: string }) => void;
const host = vi.hoisted(() => ({
  receive: new Map<string, Receive>(),
  shared: vi.fn(async () => true),
  reply: vi.fn(),
}));

vi.mock("vscode", () => ({
  ViewColumn: { Active: 1 },
  Uri: { joinPath: vi.fn() },
  l10n: { t: (text: string) => text },
  window: {
    createWebviewPanel: (view: string) => ({
      webview: { onDidReceiveMessage: (receive: Receive) => host.receive.set(view, receive) },
      onDidDispose: vi.fn(),
    }),
  },
}));
vi.mock("./webviewBundleShell", () => ({ makeNonce: () => "nonce", renderBundleShell: () => "" }));
vi.mock("./webviewHostBridge", () => ({
  handleSharedHostMessage: host.shared, respondToWebview: host.reply, postToWebview: vi.fn(),
}));
vi.mock("../gateway/gateway", () => ({ getBaseUrl: () => "https://offline.invalid" }));
vi.mock("../diagnostics/errorReporter", () => ({ logLine: vi.fn() }));
vi.mock("../host/hostLog", () => ({ hostLog: vi.fn() }));
vi.mock("../bfApi", () => ({}));
vi.mock("../project/projectState", () => ({}));
vi.mock("../auth/authLabels", () => ({}));
vi.mock("../attachments/hostAttachmentDownload", () => ({}));
vi.mock("./canvasHostActions", () => ({}));
vi.mock("./modelStudioSaveTargets", () => ({}));
vi.mock("./modelStudioSaveFolder", () => ({ createSaveFolders: () => ({}) }));
vi.mock("./modelStudioStreamSave", () => ({ createStreamSaveSessions: () => ({}) }));

it("regression: the coach bypasses every shared host call while the ordinary Studio keeps token refresh", async () => {
  const context = {} as ExtensionContext;
  const recommend = vi.fn(async (_summary: string) => "advice");
  ModelStudioPanel.open(context);
  ModelStudioPanel.coached(context, { id: "offline", label: "Local", recommend });

  // Send through the real WebviewPanelBase listener, including the panel-specific override.
  const coach = host.receive.get("builderforce.trainingCoach")!;
  expect(SHARED_HOST_MESSAGES).toContain("token.refresh");
  for (const type of SHARED_HOST_MESSAGES) coach({ type, id: "blocked" });
  coach({ type: "modelStudio.coach", id: "request", summary: "results" });
  await vi.waitFor(() => expect(host.reply).toHaveBeenCalledWith(expect.anything(), "request", true, "advice", undefined));
  expect(host.reply).toHaveBeenCalledTimes(1);
  expect(recommend).toHaveBeenCalledWith("results");
  expect(host.shared).not.toHaveBeenCalled();

  const refresh = { type: "token.refresh", id: "regular" };
  host.receive.get("builderforce.modelStudio")!(refresh);
  expect(host.shared).toHaveBeenCalledTimes(1);
  expect(host.shared).toHaveBeenCalledWith(context, expect.anything(), refresh, expect.anything());
});
