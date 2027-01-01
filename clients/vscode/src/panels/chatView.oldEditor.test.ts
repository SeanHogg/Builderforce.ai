import { expect, it, vi } from "vitest";

const editor = vi.hoisted(() => ({ executeCommand: vi.fn(async () => undefined), registerWebviewViewProvider: vi.fn() }));
vi.mock("vscode", () => ({
  version: "1.101.0",
  commands: { executeCommand: editor.executeCommand },
  window: { registerWebviewViewProvider: editor.registerWebviewViewProvider },
}));
vi.mock("./webviewShared", () => ({ renderWebviewHtml: () => "" }));
vi.mock("./webviewHostBridge", () => ({ handleSharedHostMessage: async () => false }));
vi.mock("../workspace/workspaceSurface", () => ({ WorkspaceSurface: class {} }));

import { registerChatView, revealChatView } from "./chatView";

it("regression: an editor with no chat area registers no chat view, so the chat opens as a tab", async () => {
  registerChatView({ subscriptions: [] } as never);
  expect(editor.registerWebviewViewProvider).not.toHaveBeenCalled();
  expect(editor.executeCommand).toHaveBeenCalledWith("setContext", "builderforce.doesNotSupportSecondarySidebar", true);
  await expect(revealChatView()).resolves.toBe(false);
});
