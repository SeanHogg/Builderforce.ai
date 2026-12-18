import { describe, expect, it, vi } from "vitest";
import { fakeWorkspacePort, folderRef } from "@builderforce/composer-commands/testing";
import type { ComposerOutcome } from "@seanhogg/builderforce-brain-embedded/composerCommands";
import { chatOfRun, launchAppToolDef } from "./launchAppTool";

const app = folderRef("app");
const opened: ComposerOutcome = { handled: true, reply: { kind: "text", tone: "info", lines: ["Launched app."], link: "https://localhost:4000/" } };

function tool() {
  const runComposerLine = vi.fn(async (_line: string, _chatId?: number) => opened);
  const def = launchAppToolDef({ port: () => fakeWorkspacePort([app], {}), runComposerLine, launched: async () => false });
  return { def, runComposerLine };
}

describe("workspace_launch_app records in the run's chat", () => {
  it("chatOfRun: a chat run's key is its chat; a child run's key and no run are not", () => {
    expect(chatOfRun({ runKey: 42 })).toBe(42);
    expect(chatOfRun({ runKey: -3 })).toBeUndefined();
    expect(chatOfRun({ runKey: 0 })).toBeUndefined();
    expect(chatOfRun({})).toBeUndefined();
    expect(chatOfRun(undefined)).toBeUndefined();
  });

  it("regression: the launch line is passed the run's chat id, so no new chat is created per launch", async () => {
    const { def, runComposerLine } = tool();
    await def.execute({}, app.path, { runKey: 42 });
    expect(runComposerLine).toHaveBeenCalledWith(`/launch "${app.path}"`, 42);
  });

  it("without a chat run the line is passed with no chat id (the host then opens its own chat)", async () => {
    const { def, runComposerLine } = tool();
    await def.execute({}, app.path);
    expect(runComposerLine).toHaveBeenCalledWith(`/launch "${app.path}"`, undefined);
  });
});
