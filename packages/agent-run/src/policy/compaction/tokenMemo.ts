/**
 * policy/compaction/tokenMemo - the compaction estimator's counts, kept per row and per tool schema while their input is unchanged.
 *
 * Every turn measures the whole transcript twice (the compaction gate and the spend hold) and the advertised tool schemas up to three
 * times (compaction, hold, the `context.tools` event). A transcript row and a tool schema rarely change between turns, so a count is
 * kept against the very fields it was derived from (`rowMemo`) and recomputed only when one of them is a different value: a row whose
 * content was rewritten (`rewriteRow`) or whose tool calls or parts were replaced is counted again, never read stale. The numbers are
 * the estimator's own (`messageTokens`, `defaultEstimateTokens`), so every count is exactly what an uncached count gives.
 *
 * Bounded: each memo is a WeakMap keyed on the row or schema object, so it lives only as long as the row does, and a checkpoint that
 * comes back through a store brings new objects (nothing is read across a resume). It relies on the transcript's no-mutation
 * contract (`RunMessage`, `contractModel.ts`): a tool call, a part or a schema is never edited in place.
 *
 * No `node:*` imports, no DOM: this file is compiled into the Worker, the browser and Node.
 */

import { estimateTokensFromChars } from "@builderforce/workload";
import type { RunMessage } from "../../contract.js";
import { jsonChars } from "../../jsonListChars.js";
import { rowMemo } from "../../rowMemo.js";
import { defaultEstimateTokens, messageTokens, type PackMessage } from "./pack.js";

const packTokens = rowMemo<PackMessage, number>(
  (r, k) => r.content === k.content && r.tool_calls === k.tool_calls,
  (row) => messageTokens(row, defaultEstimateTokens),
);

/** One packer-shaped row's tokens (`messageTokens`), kept while its text and tool-call list are the same. Non-text content is counted every time. */
export function packRowTokens(row: Record<string, unknown> | PackMessage): number {
  if (typeof row.content !== "string") return messageTokens(row as PackMessage, defaultEstimateTokens);
  return packTokens(row as PackMessage);
}

/** Tokens of packer-shaped rows: the sum `tokensOf` gives, one memoized row at a time. */
export function packRowsTokens(rows: readonly (Record<string, unknown> | PackMessage)[]): number {
  let total = 0;
  for (const row of rows) total += packRowTokens(row);
  return total;
}

/**
 * A counter of run rows through `view` (the row as the packer measures it), kept per row while every field a view reads that can
 * change its count is the same: content, tool calls, parts, and the role/custom flag the view may rewrite. One memo per view.
 */
export function runRowTokenCounter(view: (row: RunMessage) => PackMessage): (row: RunMessage) => number {
  return rowMemo<RunMessage, number>(
    (r, k) => r.content === k.content && r.toolCalls === k.toolCalls && r.parts === k.parts && r.custom === k.custom && r.role === k.role,
    (row) => messageTokens(view(row), defaultEstimateTokens),
  );
}

/**
 * Tokens of a tool-schema list as one JSON document: exactly `defaultEstimateTokens(JSON.stringify(tools))`, the one chars-per-token
 * ceiling (`estimateTokensFromChars`, the heuristic `defaultEstimateTokens` applies to a text) over the list's serialized length.
 * That length is summed from each schema's own kept length (`jsonListChars`), so a per-turn list of the same schemas (a fresh array,
 * reordered, or sharing only some of them) serializes only the schemas it has not seen, and no list is held. A value that is not a
 * list (a caller's single schema object) is counted the same way, `defaultEstimateTokens(JSON.stringify(tools) ?? "")`, through
 * `jsonChars`.
 */
export function toolListTokens(tools: unknown): number {
  return estimateTokensFromChars(jsonChars(tools));
}
