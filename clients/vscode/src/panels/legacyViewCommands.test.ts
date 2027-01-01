import { expect, it, vi } from "vitest";

const editor = vi.hoisted(() => ({ commands: new Map<string, () => unknown>(), executeCommand: vi.fn(async () => undefined) }));
vi.mock("vscode", () => ({
  Disposable: { from: () => ({ dispose: () => undefined }) },
  commands: {
    executeCommand: editor.executeCommand,
    registerCommand: (id: string, run: () => unknown) => { editor.commands.set(id, run); return { dispose: () => undefined }; },
  },
}));

import { registerLegacyViewCommands } from "./legacyViewCommands";

it("regression: a keybinding on a former sidebar section opens the place the section moved to", async () => {
  const openPlace = vi.fn(async () => undefined);
  const openChat = vi.fn(async () => undefined);
  const openInsights = vi.fn(async () => undefined);
  registerLegacyViewCommands({ openPlace, openChat, openInsights });
  const places = {
    welcome: { kind: "needsYou" }, work: { kind: "needsYou" }, inbox: { kind: "needsYou" },
    localWork: { kind: "changes" }, changes: { kind: "changes" },
    evermind: { kind: "knowledge", section: "evermind" }, skills: { kind: "knowledge", section: "skills" },
    voiceMarketplace: { kind: "marketplace" },
  };
  for (const [view, place] of Object.entries(places)) {
    await editor.commands.get(`builderforce.${view}.focus`)!();
    expect(openPlace, view).toHaveBeenLastCalledWith(place);
  }
  await editor.commands.get("builderforce.health.focus")!();
  // Without a project too: the panel decides, and no picker stands in the way.
  expect(openInsights).toHaveBeenCalledOnce();
  expect(editor.executeCommand).not.toHaveBeenCalled();
  await editor.commands.get("builderforce.chatViewSidebar.focus")!();
  expect(openChat).toHaveBeenCalledOnce();
  expect(editor.commands.size).toBe(10);
});
