import { join } from "node:path";
import type { AgentWorldConnectId } from "../panels/agentWorldFrames";
import { AGENT_WORLD_HOOK_SCRIPT } from "./claudeHookReport";

/**
 * Connect an outside agent to the Agent World (the shell's Connect menu, `agentWorld.connect`). Pure behind its ports, so the
 * trust gate, the merge and the never-overwrite rule are tested without an editor (`agentWorldConnectHost.ts` is the editor's
 * side). `mcp`: the workspace MCP server already offers `world_report` (`registerWorkspaceMcp.ts`), so there is nothing to
 * write. `claude-code`: hooks running the extension's `agentWorldHook.js` are MERGED into `<workspace>/.claude/settings.local.json` (machine-local: it holds this extension's absolute path, so it must not be committed).
 */

export interface ConnectFs {
  /** The file's text, or undefined when it does not exist (any other failure throws). */
  readText(path: string): Promise<string | undefined>;
  /** Write the file, creating its folder. */
  writeText(path: string, text: string): Promise<void>;
}

export interface ConnectPorts {
  trusted(): boolean;
  /** The workspace folder the hooks are written into (the first open one), or undefined when none is open. */
  workspaceRoot(): string | undefined;
  /** The extension's install folder: the hook runs `<extensionPath>/out/agentWorldHook.js`. */
  extensionPath: string;
  fs: ConnectFs;
  /** Ask the person (modal) before `file` is written; true to go on. */
  confirm(file: string): Promise<boolean>;
}

export type ConnectOutcome =
  | { kind: "untrusted" }
  | { kind: "no-workspace" }
  | { kind: "cancelled" }
  /** MCP: the `world_report` tool is offered by the workspace MCP server. */
  | { kind: "registered" }
  /** `changed: false` when every hook was already there. */
  | { kind: "connected"; file: string; changed: boolean }
  /** The settings file is not JSON (or not a settings object): it is left exactly as it is. */
  | { kind: "unparsable"; file: string; reason: string };

/** The Claude Code hook events the Agent World listens to; the tool events take every tool. */
export const CLAUDE_HOOK_EVENTS = ["SessionStart", "UserPromptSubmit", "PreToolUse", "PostToolUse", "Stop", "SessionEnd"] as const;
const TOOL_EVENTS = new Set<string>(["PreToolUse", "PostToolUse"]);

/** The hook command: forward slashes, so the same line runs under cmd, PowerShell and a POSIX shell. */
export function agentWorldHookCommand(extensionPath: string): string {
  const script = join(extensionPath, "out", AGENT_WORLD_HOOK_SCRIPT).replace(/\\/g, "/");
  // Double quotes still allow expansion in the shells used by Claude Code.
  if (/["$`%!\r\n\0]/.test(script)) throw new Error("Unsafe extension installation path");
  return `node "${script}"`;
}

export function claudeSettingsFile(root: string): string {
  return join(root, ".claude", "settings.local.json");
}

type Json = Record<string, unknown>;
const isObject = (value: unknown): value is Json => !!value && typeof value === "object" && !Array.isArray(value);

/** A hook entry's command, when it runs this extension's hook script (any version of the extension). */
function isOurHook(hook: unknown): hook is Json & { command: string } {
  return isObject(hook) && hook.type === "command" && typeof hook.command === "string"
    && /^node "[^"\r\n]+"$/.test(hook.command) && hook.command.endsWith(`/out/${AGENT_WORLD_HOOK_SCRIPT}"`);
}

/**
 * Pure: `settings` with the Agent World hooks merged in. Every other key and hook is kept. An entry already running the hook
 * script is not added again (a stale extension path in it is brought up to date). Throws when the file's shape is not a
 * Claude Code settings object, so nothing is written over it.
 */
export function mergeAgentWorldHooks(settings: unknown, command: string): { settings: Json; changed: boolean } {
  if (!isObject(settings)) throw new Error("the settings file is not a JSON object");
  if (settings.hooks !== undefined && !isObject(settings.hooks)) throw new Error("\"hooks\" is not an object");
  const hooks: Json = { ...(settings.hooks as Json | undefined) };
  let changed = false;
  for (const event of CLAUDE_HOOK_EVENTS) {
    const current = hooks[event];
    if (current !== undefined && !Array.isArray(current)) throw new Error(`"hooks.${event}" is not a list`);
    const entries = [...((current as unknown[] | undefined) ?? [])];
    let found = false;
    for (let i = 0; i < entries.length; i++) {
      const entry = entries[i];
      if (!isObject(entry) || !Array.isArray(entry.hooks)) continue;
      const inner = entry.hooks as unknown[];
      const at = inner.findIndex(isOurHook);
      if (at < 0) continue;
      found = true;
      if ((inner[at] as { command: string }).command !== command) {
        const next = [...inner];
        next[at] = { ...(inner[at] as Json), command };
        entries[i] = { ...entry, hooks: next };
        changed = true;
      }
    }
    if (!found) {
      entries.push({ ...(TOOL_EVENTS.has(event) ? { matcher: "*" } : {}), hooks: [{ type: "command", command }] });
      changed = true;
    }
    hooks[event] = entries;
  }
  return { settings: changed ? { ...settings, hooks } : settings, changed };
}

/** Read and merge; an unparsable file is reported, never replaced. */
async function merged(ports: ConnectPorts, file: string, command: string): Promise<{ settings: Json; changed: boolean } | { reason: string }> {
  const text = await ports.fs.readText(file);
  try {
    return mergeAgentWorldHooks(text === undefined ? {} : JSON.parse(text), command);
  } catch (error) {
    // JSON.parse errors can contain excerpts of private settings.
    if (!(error instanceof Error)) throw error;
    return { reason: error instanceof SyntaxError ? "Invalid JSON" : error.message };
  }
}

export async function connectAgentSource(id: AgentWorldConnectId, ports: ConnectPorts): Promise<ConnectOutcome> {
  if (!ports.trusted()) return { kind: "untrusted" };
  if (id === "mcp") return { kind: "registered" };
  const root = ports.workspaceRoot();
  if (!root) return { kind: "no-workspace" };
  const file = claudeSettingsFile(root);
  const command = agentWorldHookCommand(ports.extensionPath);
  const first = await merged(ports, file, command);
  if ("reason" in first) return { kind: "unparsable", file, reason: first.reason };
  if (!first.changed) return { kind: "connected", file, changed: false };
  if (!await ports.confirm(file)) return { kind: "cancelled" };
  if (!ports.trusted()) return { kind: "untrusted" };
  if (ports.workspaceRoot() !== root) return { kind: "cancelled" };
  // Read again after the modal: the person may have edited the file while it was open.
  const next = await merged(ports, file, command);
  if ("reason" in next) return { kind: "unparsable", file, reason: next.reason };
  if (next.changed) await ports.fs.writeText(file, `${JSON.stringify(next.settings, null, 2)}\n`);
  return { kind: "connected", file, changed: next.changed };
}
