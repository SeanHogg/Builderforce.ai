import { homedir } from "node:os";
import { join } from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";

const configListeners = vi.hoisted(() => [] as Array<(e: { affectsConfiguration: (s: string) => boolean }) => void>);

vi.mock("vscode", () => ({
  l10n: { t: (message: string, ...args: unknown[]) => message.replace(/\{(\d+)\}/g, (_m, i: string) => String(args[Number(i)])) },
  EventEmitter: class {
    private readonly listeners: Array<() => void> = [];
    event = (listener: () => void): { dispose(): void } => {
      this.listeners.push(listener);
      return { dispose() {} };
    };
    fire(): void {
      for (const l of this.listeners) l();
    }
    dispose(): void {}
  },
  workspace: {
    onDidChangeConfiguration: (listener: (e: { affectsConfiguration: (s: string) => boolean }) => void) => {
      configListeners.push(listener);
      return { dispose() {} };
    },
    getConfiguration: () => ({ get: () => undefined }),
  },
}));
vi.mock("../host/hostLog", () => ({ hostLog: vi.fn() }));

import { builtInAgents } from "./localAgentCatalog";
import { LocalAgentRegistry, type LocalAgentRegistryPorts } from "./localAgentRegistry";

function registry(files: string[], userEntries: unknown = [], platform: NodeJS.Platform = "linux", acp = "builderforce") {
  const present = new Set(files);
  const ports: LocalAgentRegistryPorts = {
    builtIns: () => builtInAgents(acp),
    userEntries: () => userEntries,
    lookup: { platform, env: { PATH: platform === "win32" ? "C:\\bin" : "/bin", PATHEXT: ".EXE;.CMD" }, isFile: async (p) => present.has(p) },
    ...(platform === "win32" ? { comSpec: "C:\\Windows\\cmd.exe" } : {}),
  };
  return new LocalAgentRegistry(ports);
}

beforeEach(() => {
  configListeners.length = 0;
});

describe("LocalAgentRegistry", () => {
  it("regression: the builderforce agent resolves to `<acpCommand> acp`", async () => {
    const r = registry(["/bin/builderforce"]);
    expect(await r.resolve("builderforce")).toMatchObject({ id: "builderforce", spawn: { file: "/bin/builderforce", args: ["acp"] } });
    const custom = registry(["/opt/bf/bf"], [], "linux", "/opt/bf/bf");
    expect(await custom.resolve("builderforce")).toMatchObject({ spawn: { file: "/opt/bf/bf", args: ["acp"] } });
  });

  it("lists every agent, available when its CLI and its launcher are both on PATH", async () => {
    const r = registry(["/bin/builderforce", "/bin/claude", "/bin/npx", "/bin/kimi"]);
    const list = await r.list();
    expect(list.map((o) => [o.id, o.available])).toEqual([
      ["builderforce", true], ["claude-code", true], ["codex", false], ["kimi", true], ["grok", false], ["gemini", false],
    ]);
    expect(list.find((o) => o.id === "codex")?.detail).toBe('"codex" was not found on PATH');
  });

  it("discovers Grok in its standard install directory and prefers the PATH launcher", async () => {
    const binary = join(homedir(), ".grok/bin", process.platform === "win32" ? "grok.EXE" : "grok");
    const installed = registry([binary], [], process.platform);
    expect((await installed.resolve("grok"))?.spawn).toEqual({ file: binary, args: ["agent", "stdio"] });
    expect((await registry(["/bin/grok", binary]).resolve("grok"))?.spawn.file).toBe("/bin/grok");
    expect(await registry([binary], [{ id: "grok", command: "custom-grok" }], process.platform).resolve("grok")).toBeUndefined();
  });

  it("says which command is missing when the CLI is there but its launcher is not", async () => {
    const r = registry(["/bin/claude"]);
    expect((await r.list()).find((o) => o.id === "claude-code")).toMatchObject({ available: false, detail: '"npx" was not found on PATH (it starts this agent)' });
    expect(await r.resolve("claude-code")).toBeUndefined();
  });

  it("launches an npm-installed .cmd through cmd.exe on Windows", async () => {
    const r = registry(["C:\\bin\\codex.CMD", "C:\\bin\\npx.CMD"], [], "win32");
    expect((await r.resolve("codex"))?.spawn).toMatchObject({ file: "C:\\Windows\\cmd.exe", windowsVerbatimArguments: true });
  });

  it("offers a registered agent and applies an override", async () => {
    const r = registry(["/bin/mine", "/bin/kimi-nightly"], [{ id: "mine", label: "Mine", command: "mine" }, { id: "kimi", command: "kimi-nightly" }]);
    const list = await r.list();
    expect(list.find((o) => o.id === "mine")).toEqual({ id: "mine", label: "Mine", available: true });
    expect((await r.resolve("kimi"))?.spawn.file).toBe("/bin/kimi-nightly");
  });

  it("caches the detection until refresh, which tells the listeners", async () => {
    const present = new Set<string>();
    const ports: LocalAgentRegistryPorts = {
      builtIns: () => builtInAgents("builderforce"),
      userEntries: () => [],
      lookup: { platform: "linux", env: { PATH: "/bin" }, isFile: async (p) => present.has(p) },
    };
    const r = new LocalAgentRegistry(ports);
    expect(await r.resolve("builderforce")).toBeUndefined();
    present.add("/bin/builderforce");
    expect(await r.resolve("builderforce")).toBeUndefined();
    const changed = vi.fn();
    r.onDidChange(changed);
    r.refresh();
    expect(changed).toHaveBeenCalledOnce();
    expect(await r.resolve("builderforce")).toBeDefined();
  });

  it("re-detects when the agent settings change, and ignores other settings", () => {
    const r = registry([]);
    const changed = vi.fn();
    r.onDidChange(changed);
    configListeners[0]?.({ affectsConfiguration: (s) => s === "builderforce.agents" });
    configListeners[0]?.({ affectsConfiguration: (s) => s === "builderforce.agentRuntime" });
    configListeners[0]?.({ affectsConfiguration: () => false });
    expect(changed).toHaveBeenCalledTimes(2);
  });

  it("answers undefined for an unknown agent", async () => {
    const r = registry([]);
    expect(await r.resolve("nope")).toBeUndefined();
    expect(await r.definition("nope")).toBeUndefined();
    expect(await r.unavailableDetail("nope")).toBeUndefined();
  });
});
