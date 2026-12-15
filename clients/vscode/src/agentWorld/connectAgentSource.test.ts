import { describe, expect, it, vi } from "vitest";
import {
  agentWorldHookCommand, CLAUDE_HOOK_EVENTS, claudeSettingsFile, connectAgentSource, mergeAgentWorldHooks, type ConnectPorts,
} from "./connectAgentSource";

const ROOT = "/work/app";
const EXTENSION = "/ext/builderforce-1.0.0";
const FILE = claudeSettingsFile(ROOT);
const COMMAND = agentWorldHookCommand(EXTENSION);

/** Ports over an in-memory file map. */
function fakePorts(files: Record<string, string> = {}, overrides: Partial<ConnectPorts> = {}) {
  const store = new Map(Object.entries(files));
  const writeText = vi.fn(async (path: string, text: string) => { store.set(path, text); });
  const confirm = vi.fn(async () => true);
  const ports: ConnectPorts = {
    trusted: () => true,
    workspaceRoot: () => ROOT,
    extensionPath: EXTENSION,
    fs: { readText: async (path) => store.get(path), writeText },
    confirm,
    ...overrides,
  };
  return { ports, store, writeText, confirm };
}

const ourHooks = (settings: { hooks: Record<string, { hooks: { command: string }[] }[]> }, event: string) =>
  settings.hooks[event].flatMap((entry) => entry.hooks).filter((hook) => hook.command.includes("agentWorldHook.js"));

describe("connectAgentSource", () => {
  it("quotes spaces and refuses shell expansion in the script path", () => {
    expect(agentWorldHookCommand("/ext/with space")).toBe('node "/ext/with space/out/agentWorldHook.js"');
    for (const path of ['bad"', "bad$", "bad`", "%bad%", "bad\n"]) expect(() => agentWorldHookCommand(path)).toThrow();
  });

  it("preserves commands that only mention the hook and refuses blank settings", async () => {
    const other = { type: "command", command: "echo agentWorldHook.js" };
    const { settings } = mergeAgentWorldHooks({ hooks: { Stop: [{ hooks: [other] }] } }, COMMAND);
    expect(settings.hooks).toMatchObject({ Stop: [{ hooks: [other] }, { hooks: [{ command: COMMAND }] }] });
    const { ports, writeText } = fakePorts({ [FILE]: "  " });
    expect((await connectAgentSource("claude-code", ports)).kind).toBe("unparsable");
    expect(writeText).not.toHaveBeenCalled();
  });

  it("refuses in an untrusted workspace and touches nothing", async () => {
    const { ports, writeText, confirm } = fakePorts({}, { trusted: () => false });
    expect(await connectAgentSource("claude-code", ports)).toEqual({ kind: "untrusted" });
    expect(await connectAgentSource("mcp", ports)).toEqual({ kind: "untrusted" });
    expect(confirm).not.toHaveBeenCalled();
    expect(writeText).not.toHaveBeenCalled();
  });

  it("mcp: nothing to write, the world_report tool is registered", async () => {
    const { ports, writeText } = fakePorts();
    expect(await connectAgentSource("mcp", ports)).toEqual({ kind: "registered" });
    expect(writeText).not.toHaveBeenCalled();
  });

  it("merges the hooks into existing settings, keeping every other key and hook, after the person confirms", async () => {
    const existing = {
      model: "opus",
      hooks: { PreToolUse: [{ matcher: "Bash", hooks: [{ type: "command", command: "lint.sh" }] }] },
    };
    const { ports, store, confirm } = fakePorts({ [FILE]: JSON.stringify(existing) });
    expect(await connectAgentSource("claude-code", ports)).toEqual({ kind: "connected", file: FILE, changed: true });
    expect(confirm).toHaveBeenCalledWith(FILE);
    const written = JSON.parse(store.get(FILE)!);
    expect(written.model).toBe("opus");
    expect(written.hooks.PreToolUse[0]).toEqual(existing.hooks.PreToolUse[0]);
    for (const event of CLAUDE_HOOK_EVENTS) expect(ourHooks(written, event).map((hook) => hook.command)).toEqual([COMMAND]);
  });

  it("does not add a hook that is already there (no duplicate, no write, no prompt)", async () => {
    const once = mergeAgentWorldHooks({}, COMMAND).settings;
    const { ports, writeText, confirm } = fakePorts({ [FILE]: JSON.stringify(once) });
    expect(await connectAgentSource("claude-code", ports)).toEqual({ kind: "connected", file: FILE, changed: false });
    expect(confirm).not.toHaveBeenCalled();
    expect(writeText).not.toHaveBeenCalled();
    expect(mergeAgentWorldHooks(once, COMMAND).changed).toBe(false);
  });

  it("brings a stale extension path up to date instead of adding a second entry", () => {
    const stale = mergeAgentWorldHooks({}, agentWorldHookCommand("/ext/builderforce-0.9.0")).settings;
    const { settings, changed } = mergeAgentWorldHooks(stale, COMMAND);
    expect(changed).toBe(true);
    for (const event of CLAUDE_HOOK_EVENTS) expect(ourHooks(settings as never, event).map((hook) => hook.command)).toEqual([COMMAND]);
  });

  it("leaves an unparsable settings file exactly as it is", async () => {
    const { ports, store, writeText } = fakePorts({ [FILE]: "{ not json" });
    const outcome = await connectAgentSource("claude-code", ports);
    expect(outcome.kind).toBe("unparsable");
    expect(writeText).not.toHaveBeenCalled();
    expect(store.get(FILE)).toBe("{ not json");
    const { ports: badShape, writeText: noWrite } = fakePorts({ [FILE]: JSON.stringify({ hooks: [] }) });
    expect((await connectAgentSource("claude-code", badShape)).kind).toBe("unparsable");
    expect(noWrite).not.toHaveBeenCalled();
  });

  it("writes nothing when the person cancels, and creates the file when there is none", async () => {
    const cancelled = fakePorts({}, { confirm: async () => false });
    expect(await connectAgentSource("claude-code", cancelled.ports)).toEqual({ kind: "cancelled" });
    expect(cancelled.writeText).not.toHaveBeenCalled();
    const fresh = fakePorts();
    expect(await connectAgentSource("claude-code", fresh.ports)).toEqual({ kind: "connected", file: FILE, changed: true });
    expect(JSON.parse(fresh.store.get(FILE)!).hooks.PreToolUse[0]).toEqual({ matcher: "*", hooks: [{ type: "command", command: COMMAND }] });
  });

  it("needs an open folder", async () => {
    const { ports } = fakePorts({}, { workspaceRoot: () => undefined });
    expect(await connectAgentSource("claude-code", ports)).toEqual({ kind: "no-workspace" });
  });
});
