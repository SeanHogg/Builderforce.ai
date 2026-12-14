import { expect, it, vi } from "vitest";
import type { ExtensionContext } from "vscode";

const ui = vi.hoisted(() => ({
  commands: new Map<string, () => Promise<void>>(),
  showQuickPick: vi.fn(),
  remote: vi.fn(),
}));
vi.mock("vscode", () => ({
  l10n: { t: (text: string) => text },
  window: { showQuickPick: ui.showQuickPick },
  commands: { registerCommand: (id: string, fn: () => Promise<void>) => ui.commands.set(id, fn) },
}));
vi.mock("../gateway/gateway", () => ({ getApiKey: async () => undefined }));
vi.mock("./byoConnections", () => ({ manageByoConnections: ui.remote }));

import { registerLocalConnections } from "./localConnectionCommands";
it("regression: managing connections signed out opens local account actions", async () => {
  registerLocalConnections({ secrets: { get: async () => undefined, onDidChange: vi.fn() }, subscriptions: [] } as unknown as ExtensionContext, vi.fn());
  await ui.commands.get("builderforce.manageByoConnections")!();
  expect(ui.remote).not.toHaveBeenCalled();
  expect(ui.showQuickPick.mock.calls[0]?.[0].map((row: { label: string }) => row.label)).toEqual([
    "Add an API key", "Remove an API key", "Use Kimi Code login", "Manage installed agents", "Sign in",
  ]);
});
