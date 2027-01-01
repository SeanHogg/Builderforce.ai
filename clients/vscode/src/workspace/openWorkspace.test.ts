import { describe, expect, it } from "vitest";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

/**
 * Where a conversation lands (the agent chat area vs an editor tab) is decided in ONE
 * place. An entry point that calls `BuilderForcePanel.open` directly would open a tab
 * while every other entry opens the chat view — two answers to "open my chat".
 */
describe("openWorkspace is the only way into the workspace", () => {
  it("no module but the router opens the editor panel directly", () => {
    const srcRoot = join(__dirname, "..");
    const callers = (readdirSync(srcRoot, { recursive: true }) as string[])
      .map((name) => name.split("\\").join("/"))
      .filter((name) => name.endsWith(".ts") && !name.endsWith(".test.ts"))
      .filter((name) => readFileSync(join(srcRoot, name), "utf8").includes("BuilderForcePanel.open("));
    expect(callers).toEqual(["workspace/openWorkspace.ts"]);
  });

  it("sends a reuse-mode chat to the chat view and boards to the editor", () => {
    const router = readFileSync(join(__dirname, "openWorkspace.ts"), "utf8");
    expect(router).toMatch(/surface === "chat" && !opts\?\.sessionId && getSessionTabMode\(\) === "reuse"/);
    expect(router).toContain("revealChatView(intent)");
  });

  it("regression: every command that opens a board opens its World, never the flat board that was removed", () => {
    const extension = readFileSync(join(__dirname, "..", "extension.ts"), "utf8");
    const openers = [...extension.matchAll(/openWorkspace\(context, undefined, \{([^}]*\bsessionId\b[^}]*)\}/g)].map((match) => match[1]!);
    expect(openers.length).toBeGreaterThan(0);
    for (const opener of openers) expect(opener).toContain('surface: "room"');
    const visualization = readFileSync(join(__dirname, "..", "panels", "visualizationPanel.ts"), "utf8");
    for (const source of [extension, visualization]) expect(source).not.toMatch(/surface: "graph"/);
  });
});
