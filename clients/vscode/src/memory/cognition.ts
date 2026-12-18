/**
 * Evermind Write-Through Cognition for the IDE agent — SHARED, not local disk.
 *
 * Gives the in-editor agent the same self-updating memory the cloud/on-prem agents
 * have, backed by the SHARED per-project facts store on the server
 * (`/api/projects/:id/facts`, migration 0276) — NOT a `<workspace>/.builderforce`
 * file. So a fact the editor remembers is recalled by the cloud + on-prem runs on
 * that project, and vice versa: one project memory, every surface. Write-through
 * (replace-on-write by stable key) is enforced server-side.
 */

import type * as vscode from "vscode";
import { memoryRecallTool, memoryRememberTool, type Capability, type MemoryCapability, type MemoryRecallResult, type MemoryRememberResult } from "@builderforce/agent-tools";
import { advertiseName } from "@seanhogg/builderforce-mcp";
import { memoryArgsError, memoryFailureText, type MemoryToolName, type UnsupportedMemoryParams } from "@seanhogg/builderforce-memory/tool-contract";
import { recallProjectFacts, rememberProjectFact } from "../bfApi";
import type { ToolDef } from "../tools/fileTools";
import { toolMutating } from "../tools/toolMutating";
import { staleNote, staleReferences } from "./memoryStaleness";

/** Facts a single `recall_facts` call hands back by default. */
const RECALL_DEFAULT_LIMIT = 5;
const RECALL_MAX_LIMIT = 20;
const MEMORY_CAPABILITIES: ReadonlySet<Capability> = new Set<Capability>(["memory"]);
const recallSchema = memoryRecallTool.schema.function.parameters;
const rememberSchema = memoryRememberTool.schema.function.parameters;
const rememberProperties = rememberSchema.properties ?? {};

/**
 * The canonical `memory_remember` parameters `remember_fact` does not advertise: the shared project facts
 * store keeps a key and a statement, scoped to the active project. Rejected with the reason (the memory
 * contract's pre-flight), never dropped — so a model that sends `scope: "tenant"` learns it did not apply.
 */
const REMEMBER_FACT_UNSUPPORTED: UnsupportedMemoryParams = {
  tags: "project facts keep no tags.",
  importance: "project facts have no importance.",
  ttlMs: "project facts do not expire.",
  scope: "project facts are always scoped to the active project.",
};

/**
 * The memory contract's pre-flight for one editor memory tool: a renamed (`topK`, `ttl_days`, …) or
 * unsupported parameter answers with the contract's failure text in this tool's JSON envelope.
 */
function rejectedMemoryArgs(tool: MemoryToolName, args: Record<string, unknown>, unsupported?: UnsupportedMemoryParams): string | null {
  const rejected = memoryArgsError(tool, args, unsupported);
  return rejected ? JSON.stringify({ ok: false, error: memoryFailureText(tool, rejected) }) : null;
}

function projectFactsMemory(
  secrets: vscode.SecretStorage,
  projectId: number,
  root: string,
  serverChatId?: () => Promise<number | undefined>,
): MemoryCapability {
  return {
    async recall(query, requested): Promise<MemoryRecallResult> {
      const limit = Math.min(RECALL_MAX_LIMIT, Math.max(1, Math.floor(requested ?? RECALL_DEFAULT_LIMIT)));
      const facts = await recallProjectFacts(secrets, projectId, query || undefined, limit);
      const missing = await staleReferences(root || undefined, facts.map((fact) => fact.content));
      return {
        ok: true,
        query,
        entries: facts.map(({ key, content }, index) => ({
          key,
          content,
          ...(missing[index]?.length ? { possiblyStale: staleNote(missing[index]!) } : {}),
        })),
      };
    },
    async remember(key, content): Promise<MemoryRememberResult> {
      let chatId: number | undefined;
      try {
        chatId = await serverChatId?.();
      } catch {
        return { ok: false, error: "Project memory is unavailable right now." };
      }
      const result = await rememberProjectFact(secrets, projectId, key, content, chatId != null ? { chatId } : undefined);
      if (result.ok) return { ok: true, key };
      return {
        ok: false,
        error: result.reason === "memory-off"
          ? "memory-off: Memory is OFF for this chat — nothing was remembered."
          : "Project memory is unavailable right now.",
      };
    },
  };
}

/**
 * The agent's memory pair, routed through the SHARED project facts store — the editor
 * twins of the cloud/on-prem `memory_recall` / `memory_remember` tools (and of the
 * builderforce-memory MCP a Claude Code session uses).
 *
 * `recall_facts` is the READ side. It was the half that was missing: the run could
 * remember but never ask, so every fact a prior run had written was recalled only by
 * the run-context block at turn start, and a question that arose MID-run — "where does
 * the chat list get its data?" — was answered by re-reading files. Recall costs no disk
 * read and no model tokens beyond the facts themselves; that is the token saving.
 *
 * `remember_fact` is the write side: a fact for the same key supersedes its incumbent
 * (write-through, replace-on-write), and every surface sees it. Closes over the caller's
 * secrets + the active project (the ToolDef `execute` signature can't carry them).
 */
export function cognitionToolDefs(
  secrets: vscode.SecretStorage,
  projectId: number | undefined,
  /** The run's bound SERVER chat id (`runServerChatId`), read at call time; undefined = unbound. */
  serverChatId?: () => Promise<number | undefined>,
): ToolDef[] {
  return [
    {
      name: "recall_facts",
      wireName: advertiseName("memory", "recall"),
      description:
        "Recall durable facts previously remembered about this PROJECT — root causes, where a behaviour lives, conventions, decisions — from the shared project memory every agent (cloud/on-prem/editor) writes to. Call this BEFORE searching or re-reading files to rediscover something a prior run may already have learned: it costs no disk read and no re-reading. Pass a short `query` (a topic, symbol, file or question). Returns the best-matching facts with their stable keys; an empty result means this topic has not been recorded yet — remember_fact what you learn so the next run recalls it.",
      parameters: recallSchema,
      mutating: toolMutating(memoryRecallTool.name),
      execute: async (args, root) => {
        if (!projectId) return JSON.stringify({ ok: false, error: "Select a project first — memory is scoped to the active project." });
        const rejected = rejectedMemoryArgs("memory_recall", args);
        if (rejected) return rejected;
        const query = String(args.query ?? "").trim();
        const limit = typeof args.limit === "number" && Number.isFinite(args.limit) ? args.limit : undefined;
        const memory = projectFactsMemory(secrets, projectId, root);
        // Saved editor calls can use an empty query to list the most recent facts.
        const result: MemoryRecallResult = query
          ? (await memoryRecallTool.execute({ query, limit }, { caps: { capabilities: MEMORY_CAPABILITIES, memory } })).data as unknown as MemoryRecallResult
          : await memory.recall(query, limit);
        if (!result.ok) return JSON.stringify(result);
        const facts = result.entries ?? [];
        return JSON.stringify({
          ok: true,
          query,
          total: facts.length,
          facts,
          ...(facts.length === 0
            ? { note: "No remembered facts match this query — nothing has been recorded about it yet. Work it out from the code, then remember_fact the durable result under a stable key so the next run recalls it instead of re-deriving it." }
            : {}),
        });
      },
    },
    {
      name: "remember_fact",
      wireName: advertiseName("memory", "remember"),
      description:
        "Persist a durable fact about this PROJECT under a STABLE key (e.g. 'auth-flow', 'pkg:foo') to the shared project memory every agent (cloud/on-prem/editor) reads. A new fact for the same key supersedes the old one (write-through, replace-on-write). Use for decisions, conventions, and locations worth recalling across runs and surfaces.",
      parameters: {
        ...rememberSchema,
        properties: { key: rememberProperties.key, content: rememberProperties.content },
      },
      mutating: toolMutating(memoryRememberTool.name),
      execute: async (args, root) => {
        if (!projectId) return JSON.stringify({ ok: false, error: "Select a project first — memory is scoped to the active project." });
        const rejected = rejectedMemoryArgs("memory_remember", args, REMEMBER_FACT_UNSUPPORTED);
        if (rejected) return rejected;
        const key = String(args.key ?? "");
        const content = String(args.content ?? "");
        const memory = projectFactsMemory(secrets, projectId, root, serverChatId);
        const { data } = await memoryRememberTool.execute({ key, content }, { caps: { capabilities: MEMORY_CAPABILITIES, memory } });
        // A JSON envelope, so a refusal reads as a failed call (`isFailedToolResult`), never as "saved".
        return JSON.stringify(data.ok ? { ...data, note: `Remembered '${key}' for this project (shared with all agents).` } : data);
      },
    },
  ];
}
