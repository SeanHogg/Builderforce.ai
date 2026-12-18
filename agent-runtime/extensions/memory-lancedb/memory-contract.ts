/**
 * What this plugin takes of the ONE memory tool contract (`@seanhogg/builderforce-memory/tool-contract`,
 * MEM-G117) and what it cannot honour. The schema itself is never written here: `index.ts` builds it
 * from the shared table; this file only names the gaps and reports failures in the shared shape.
 * Renamed parameters (`text` → `content`, `memoryId` → `key`, …) are the contract's own table
 * (`RENAMED_MEMORY_PARAMS`), so this plugin rejects them with the same text as every other implementation.
 */

import type { AgentToolResult } from "@seanhogg/builderforce-agents/plugin-sdk";
import {
  memoryFailureText,
  type MemoryParamName,
  type UnsupportedMemoryParams,
} from "@seanhogg/builderforce-memory/tool-contract";

/** Importance when the caller gives none — the contract's default. */
export const DEFAULT_IMPORTANCE = 0.5;

/** Characters of a recalled memory shown to the model. */
export const MEMORY_HIT_MAX_CHARS = 500;

/**
 * Canonical `memory_remember` parameters LanceDB cannot honour: rows are keyed by a generated id
 * (so `key`), and the table keeps no tags, expiry or visibility level. Rejected with the reason, never dropped.
 */
export const LANCEDB_UNSUPPORTED_REMEMBER: UnsupportedMemoryParams = {
  key: "this store assigns the id itself and returns it; pass that id to memory_forget as key.",
  tags: "this store keeps no tags.",
  ttlMs: "this store has no expiry.",
  scope: "this store has one scope.",
};

/** The same set as parameter names, for omitting them from the schema. */
export const LANCEDB_UNSUPPORTED_REMEMBER_PARAMS = Object.keys(LANCEDB_UNSUPPORTED_REMEMBER) as MemoryParamName[];

/**
 * `memory_forget` takes exactly the contract's `key` (here: a memory id). The search-to-forget `query` this
 * plugin took before the contract is rejected with what to do instead, never silently ignored.
 */
export const LANCEDB_UNSUPPORTED_FORGET: UnsupportedMemoryParams = {
  query: "memory_forget deletes by key only; find the memory's id with memory_recall, then pass it as key.",
};

/** Adds this plugin's own parameters to a contract schema. */
export function withExtension<S extends { properties: Record<string, Record<string, unknown>> }>(
  schema: S,
  extra: Record<string, Record<string, unknown>>,
): S {
  return { ...schema, properties: { ...schema.properties, ...extra } };
}

/** The details of a failed memory tool call: `status: "error"` is what the runtime reads as a failure. */
export type MemoryToolFailureDetails = { status: "error"; error: string };

/**
 * A failure in the shape every memory implementation shares — one text block `<tool> failed: <message>` —
 * flagged the way THIS runtime detects a failed tool result: `details.status === "error"`
 * (`isToolResultError`, agents/embedded-subscribe.tools.ts). `isError` mirrors it for MCP-shaped readers.
 */
export function memoryToolFailure(
  tool: string,
  err: unknown,
): AgentToolResult<MemoryToolFailureDetails> & { isError: true } {
  const message = err instanceof Error ? err.message : String(err);
  return {
    content: [{ type: "text", text: memoryFailureText(tool, err) }],
    details: { status: "error", error: message },
    isError: true,
  };
}
