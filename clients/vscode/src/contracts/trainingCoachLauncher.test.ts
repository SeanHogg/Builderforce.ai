import { readFileSync, readdirSync } from "node:fs";
import { describe, expect, it } from "vitest";

const extension = new URL("../../", import.meta.url);
const read = (file: string) => JSON.parse(readFileSync(new URL(file, extension), "utf8"));
const { commands, menus, viewsWelcome } = read("package.json").contributes;
const command = "builderforce.trainingCoach";

describe("Training Coach entry points", () => {
  it("opens the same mode picker in Agent World, chat and the launcher without a sign-in gate", () => {
    expect(menus["editor/title"]).toContainEqual(expect.objectContaining({
      command, when: "activeWebviewPanelId == builderforce.visualization",
    }));
    expect(menus["view/title"]).toContainEqual(expect.objectContaining({
      command, when: "view == builderforce.chatView || view == builderforce.launcher",
    }));
  });

  for (const file of readdirSync(extension).filter(name => /^package\.nls(?:\.[a-z-]+)?\.json$/.test(name))) {
    it("links the localized palette action without selecting a provider in " + file, () => {
      const messages = read(file);
      const action = commands.find((row: { command: string }) => row.command === command);
      const welcome = viewsWelcome.find((row: { view: string }) => row.view === "builderforce.launcher");
      const title = messages[action.title.slice(1, -1)];
      expect(title).toBeTruthy();
      expect(messages[welcome.contents.slice(1, -1)]).toContain("[" + title + "](command:" + command + ")");
    });
  }
});
