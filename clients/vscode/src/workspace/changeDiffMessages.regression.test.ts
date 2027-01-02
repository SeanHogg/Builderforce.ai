/** The two messages about uncommitted changes, through the surface's own routing: the text of all of them, and one file's diff in the editor. */
import { beforeEach, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({ diff: vi.fn(async () => "diff --git a/a.ts b/a.ts\n"), changes: vi.fn(), open: vi.fn(async () => undefined), respond: vi.fn() }));
vi.mock("vscode", () => ({
  window: { onDidChangeActiveColorTheme: () => ({ dispose() {} }), showWarningMessage: vi.fn() }, commands: { executeCommand: vi.fn() }, l10n: { t: (s: string) => s },
  EventEmitter: class { event = () => ({ dispose() {} }); fire(): void {} dispose(): void {} },
}));
vi.mock("../git/gitChanges", () => ({ detectPendingChanges: h.changes, detectPendingDiff: h.diff, watchPendingChanges: () => ({ dispose() {} }) }));
vi.mock("../git/pendingChangesController", () => ({ openPendingChange: h.open }));
vi.mock("../panels/webviewHostBridge", () => ({ postToWebview: vi.fn(), respondToWebview: h.respond }));
vi.mock("../bfApi", () => ({ getCurrentUserId: vi.fn() }));
vi.mock("../gateway/gateway", () => ({ getWebBaseUrl: () => "https://web" }));
vi.mock("../memory/personalityLimbic", () => ({ turnLimbicBlock: vi.fn() }));
vi.mock("../chat/chatDeletion", () => ({ confirmChatDelete: vi.fn() }));
vi.mock("../context/editorContext", () => ({ getEditorContext: vi.fn(), watchEditorContext: () => ({ dispose() {} }) }));
vi.mock("../context/contextPicker", () => ({ pickWorkspaceContext: vi.fn() }));
vi.mock("../models/modelState", () => ({ setSelectedModel: vi.fn(), setSelectedModelPool: vi.fn() }));
vi.mock("../panels/pageEngineBridge", () => ({ hostPageEngines: { attach: () => () => undefined } }));
vi.mock("../panels/canvasHostActions", () => ({ captureFromEditor: vi.fn(), navigateFromCanvas: vi.fn(), openCapturedFile: vi.fn() }));
vi.mock("../host/hostIngress", () => ({ hostAttachmentIngress: vi.fn() }));
vi.mock("../tools/localFetchProxy", () => ({ LocalFetchProxy: class { dispose(): void {} } }));
vi.mock("./workspaceInit", () => ({ buildWorkspaceInit: vi.fn() }));

import { WorkspaceSurface } from "./workspaceSurface";

async function send(msg: object): Promise<void> {
  const surface = new WorkspaceSurface({ secrets: {} } as never, { webview: {}, owner: {} } as never, undefined, "room");
  await surface.handle(msg as never);
  surface.dispose();
}
const CHANGE = { path: "/repo/a.ts", status: "modified" };
beforeEach(() => {
  vi.clearAllMocks();
  h.changes.mockResolvedValue({ total: 2, repos: [{ changes: [{ path: "/repo/b.ts", status: "added" }, CHANGE] }] });
});

it("regression: the request for the pending diff is answered with its text, and opens nothing", async () => {
  await send({ type: "changes.diff", id: "r1" });
  expect(h.respond).toHaveBeenCalledOnce();
  expect(h.respond.mock.calls[0]!.slice(1, 4)).toEqual(["r1", true, "diff --git a/a.ts b/a.ts\n"]);
  expect(h.open).not.toHaveBeenCalled();
});

it("regression: a file picked in the change tree opens its own diff, and a path that is not an uncommitted change opens nothing", async () => {
  await send({ type: "changes.openDiff", changePath: "/repo/a.ts" });
  expect(h.open).toHaveBeenCalledExactlyOnceWith(CHANGE);
  await send({ type: "changes.openDiff", changePath: "/elsewhere/c.ts" });
  expect(h.open).toHaveBeenCalledOnce();
  expect(h.diff).not.toHaveBeenCalled();
});
