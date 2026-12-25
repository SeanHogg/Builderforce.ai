/**
 * policy/compaction/tokenMemo - the compaction estimator's counts, kept per row and per tool list while their input is unchanged.
 *
 * Every turn measures the whole transcript twice (the compaction gate and the spend hold) and the advertised tool schemas up to three
 * times (compaction, hold, the `context.tools` event). A transcript row and a tool schema rarely change between turns, so a count is
 * kept against the very fields it was derived from and recomputed only when one of them is a different value: a row whose content
 * was rewritten (`rewriteRow`) or whose tool calls or parts were replaced is counted again, never read stale. The numbers are the
 * estimator's own (`messageTokens`, `defaultEstimateTokens`), so every count is exactly what an uncached count gives.
 *
 * Bounded: each memo is a WeakMap keyed on the row or schema object, so it lives only as long as the row does, and a checkpoint that
 * comes back through a store brings new objects (nothing is read across a resume). In-place mutation of a tool call's or part's
 * inner fields is not detected; the kernel replaces those arrays, it never edits them.
 *
 * No `node:*` imports, no DOM: this file is compiled into the Worker, the browser and Node.
 */

import type { RunMessage } from "../../contract.js";
import { defaultEstimateTokens, messageTokens, type PackMessage } from "./pack.js";

interface PackMemo {
  content: string;
  toolCalls: unknown;
  tokens: number;
}

const PACK_TOKENS = new WeakMap<object, PackMemo>();

/** One packer-shaped row's tokens (`messageTokens`), kept while its text and tool-call list are the same. Non-text content is counted every time. */
export function packRowTokens(row: Record<string, unknown> | PackMessage): number {
  const content = row.content;
  const toolCalls = row.tool_calls;
  if (typeof content !== "string") return messageTokens(row as PackMessage, defaultEstimateTokens);
  const seen = PACK_TOKENS.get(row);
  if (seen && seen.content === content && seen.toolCalls === toolCalls) return seen.tokens;
  const tokens = messageTokens(row as PackMessage, defaultEstimateTokens);
  PACK_TOKENS.set(row, { content, toolCalls, tokens });
  return tokens;
}

/** Tokens of packer-shaped rows: the sum `tokensOf` gives, one memoized row at a time. */
export function packRowsTokens(rows: readonly (Record<string, unknown> | PackMessage)[]): number {
  let total = 0;
  for (const row of rows) total += packRowTokens(row);
  return total;
}

interface RunRowMemo {
  content: string;
  toolCalls: RunMessage["toolCalls"];
  parts: RunMessage["parts"];
  custom: RunMessage["custom"];
  role: RunMessage["role"];
  tokens: number;
}

/**
 * A counter of run rows through `view` (the row as the packer measures it), kept per row while every field a view reads that can
 * change its count is the same: content, tool calls, parts, and the role/custom flag the view may rewrite. One memo per view.
 */
export function runRowTokenCounter(view: (row: RunMessage) => PackMessage): (row: RunMessage) => number {
  const memo = new WeakMap<RunMessage, RunRowMemo>();
  return (row) => {
    const seen = memo.get(row);
    if (seen && seen.content === row.content && seen.toolCalls === row.toolCalls && seen.parts === row.parts && seen.custom === row.custom && seen.role === row.role) {
      return seen.tokens;
    }
    const tokens = messageTokens(view(row), defaultEstimateTokens);
    memo.set(row, { content: row.content, toolCalls: row.toolCalls, parts: row.parts, custom: row.custom, role: row.role, tokens });
    return tokens;
  };
}

interface ToolListMemo {
  tools: readonly unknown[];
  tokens: number;
}

/** Keyed on a list's first schema; the entry holds the whole list it was counted for, element by element. */
const TOOL_LIST_TOKENS = new WeakMap<object, ToolListMemo>();

function sameElements(a: readonly unknown[], b: readonly unknown[]): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i += 1) if (a[i] !== b[i]) return false;
  return true;
}

/**
 * Tokens of a tool-schema list as one JSON document (`defaultEstimateTokens(JSON.stringify(tools))`). A fresh array of the SAME
 * schema objects in the same order (the per-turn copies of one selection) is counted once: the check is one reference compare per
 * schema, never a re-serialization.
 */
export function toolListTokens(tools: readonly unknown[]): number {
  const head = tools[0];
  const key = typeof head === "object" && head !== null ? head : undefined;
  const seen = key ? TOOL_LIST_TOKENS.get(key) : undefined;
  if (seen && sameElements(seen.tools, tools)) return seen.tokens;
  const tokens = defaultEstimateTokens(JSON.stringify(tools) ?? "");
  if (key) TOOL_LIST_TOKENS.set(key, { tools: [...tools], tokens });
  return tokens;
}
