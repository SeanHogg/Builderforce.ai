import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";

vi.mock("vscode", () => ({}));
import { openOnDesktopStartup, type DesktopStartupPorts } from "./desktopStartup";

function ports(over: Partial<DesktopStartupPorts> = {}) {
  const order: string[] = [];
  const step = (name: string) => vi.fn(async () => { order.push(name); });
  return { order, ports: { uriScheme: "synapse", enabled: () => true, openChat: step("chat"), openWorld: step("world"), restoreEditor: step("editor"), log: vi.fn(), ...over } };
}

describe("starting BuilderForce Desktop", () => {
  it("regression: opens the BuilderForce chat and the Agent World, and puts the file that was in front back", async () => {
    const start = ports();
    await openOnDesktopStartup(start.ports);
    expect(start.order).toEqual(["chat", "world", "editor"]);
  });

  it("opens nothing in another editor, nor when the person turned it off", async () => {
    for (const over of [{ uriScheme: "vscode" }, { enabled: () => false }]) {
      const start = ports(over);
      await openOnDesktopStartup(start.ports);
      expect(start.order).toEqual([]);
    }
  });

  it("one that cannot open is written to the log and never holds back the other", async () => {
    const start = ports({ openChat: async () => { throw new Error("no view"); } });
    await openOnDesktopStartup(start.ports);
    expect(start.order).toEqual(["world", "editor"]);
    expect(start.ports.log).toHaveBeenCalledWith("[desktop startup] the chat did not open: no view");
  });

  it("runs at the end of activation", () => {
    const extension = readFileSync(join(__dirname, "../extension.ts"), "utf8");
    expect(extension).toMatch(/activateConnectionRefresh\(context, projects\);[\s\S]{0,200}openOnDesktopStartup\(/);
  });
});
