import { isAbsolute, relative, resolve, sep } from "node:path";

/**
 * Shared by the Claude Code hook script (`agentWorldHook.ts`, run in the AGENT's process) and the host (`connectAgentSource.ts`,
 * `agentWorldConnectHost.ts`): where the hook writes, what it is called, and what one hook event means as Agent World events.
 * Node only, no `vscode`: the hook bundle must stay tiny.
 */

/** The workspace-relative inbox the hook appends to and the host watches: one JSON list of events per line. */
export const AGENT_WORLD_INBOX_SEGMENTS = [".builderforce", "agent-world", "inbox.jsonl"] as const;
export const AGENT_WORLD_INBOX_GLOB = AGENT_WORLD_INBOX_SEGMENTS.join("/");
/** The hook bundle's file name in the extension's `out/` (`esbuild.mjs`). */
export const AGENT_WORLD_HOOK_SCRIPT = "agentWorldHook.js";

/** The hook trims its own strings too; the host's `mapWorldReport` is the check that counts. */
const HOOK_MAX_TEXT = 500;
const WRITE_TOOLS = new Set(["Write", "Edit", "MultiEdit", "NotebookEdit"]);

const text = (value: unknown): string | undefined => (typeof value === "string" && value !== "" ? value.slice(0, HOOK_MAX_TEXT) : undefined);

/** A tool's file, workspace-relative with `/`; a file outside the workspace is not named. */
function pathOf(input: unknown, root: string): string | undefined {
  if (!input || typeof input !== "object") return undefined;
  const raw = text((input as Record<string, unknown>).file_path) ?? text((input as Record<string, unknown>).notebook_path);
  if (!raw) return undefined;
  const rel = relative(resolve(root), isAbsolute(raw) ? raw : resolve(root, raw));
  if (!rel || rel.startsWith("..") || isAbsolute(rel)) return undefined;
  return rel.split(sep).join("/");
}

/** Pure: the Agent World events one Claude Code hook payload means (none for an event it does not know). */
export function mapClaudeHook(payload: unknown, root: string): Record<string, unknown>[] {
  if (!payload || typeof payload !== "object") return [];
  const hook = payload as Record<string, unknown>;
  const agentId = text(hook.session_id);
  if (!agentId) return [];
  const joined = { type: "agent.joined", agentId, role: "agent", name: "Claude Code" };
  const tool = text(hook.tool_name);
  switch (hook.hook_event_name) {
    case "SessionStart":
      return [joined];
    case "UserPromptSubmit":
      // Prompt text may contain credentials or pasted file contents. Keep it out of the on-disk inbox.
      return [joined, { type: "agent.status", agentId, state: "thinking", newRun: true }];
    case "PreToolUse": {
      if (!tool) return [];
      const path = pathOf(hook.tool_input, root);
      return [
        { type: "agent.status", agentId, state: "executing" },
        { type: "agent.tool", agentId, tool, phase: "start", label: tool, ...(path ? { path } : {}) },
      ];
    }
    case "PostToolUse": {
      if (!tool) return [];
      const path = pathOf(hook.tool_input, root);
      const response = hook.tool_response && typeof hook.tool_response === "object" ? (hook.tool_response as Record<string, unknown>) : {};
      const ok = response.success !== false && response.is_error !== true;
      const mutating = WRITE_TOOLS.has(tool);
      return [
        { type: "agent.tool", agentId, tool, phase: "end", ok, mutating, ...(path ? { path } : {}) },
        ...(mutating && ok && path ? [{ type: "file.changed", agentId, path, tool, change: "edit" }] : []),
      ];
    }
    case "Stop":
      return [{ type: "agent.status", agentId, state: "idle", settled: true }];
    case "SessionEnd":
      return [{ type: "agent.left", agentId, ...(text(hook.reason) ? { reason: text(hook.reason) } : {}) }];
    default:
      return [];
  }
}
