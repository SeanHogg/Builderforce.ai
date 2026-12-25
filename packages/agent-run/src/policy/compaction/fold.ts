/**
 * policy/compaction/fold - ONE fold of a transcript, and what it stands for.
 *
 * The compaction hook (a run's own transcript) and a surface that folds a transcript outside a run (a manual `/compact` of a stored
 * session; a provider's overflow answered on the request in hand) both fold through {@link foldRows}: `compactMessages` over the
 * packer's rows, the folded rows back in the run's shape, and the fold's memory note with how many rows it covers, so a surface
 * making the fold durable keeps from the right place.
 *
 * No `node:*` imports, no DOM: this file is compiled into the Worker, the browser and Node.
 */

import type { RunMessage } from "../../contract.js";
import { compactMessages, type CompactOptions, type CompactResult, type CompactionSummarizer } from "./compact.js";
import type { PackMessage } from "./pack.js";
import { toPackRow, toRunRow } from "./rows.js";

/** What a fold stands for: the memory note written for the dropped middle, and how many rows it covers. */
export interface FoldMark {
  note: string;
  covered: number;
}

/**
 * What the fold stands for, for a surface that makes it durable: the memory note the packer wrote for the dropped
 * middle, and how many rows (counted from the first non-system row before the fold) it covers - everything before the
 * verbatim tail. Undefined unless the output reads as the packer's shape, so a surface never keeps from a wrong place.
 */
export function foldOf(before: readonly PackMessage[], after: readonly PackMessage[]): FoldMark | undefined {
  const members = new Set<PackMessage>(before);
  const noteAt = after.findIndex((m) => !members.has(m) && m.role !== "tool" && !m.tool_calls && typeof m.content === "string");
  if (noteAt < 0) return undefined;
  let tail = 0;
  while (tail < after.length - 1 - noteAt && tail < before.length && after[after.length - 1 - tail] === before[before.length - 1 - tail]) tail += 1;
  // Whatever sits between the note and the tail must be rows the source held (a re-injected directive), never a copy.
  for (let i = noteAt + 1; i < after.length - tail; i += 1) if (!members.has(after[i]!)) return undefined;
  const lead = before.findIndex((m) => m.role !== "system");
  const covered = before.length - tail - (lead < 0 ? 0 : lead);
  return covered > 0 ? { note: after[noteAt]!.content as string, covered } : undefined;
}

/** A fold: the compaction's result, the folded rows in the run's shape, and (when rows were dropped) what the fold stands for. */
export interface FoldResult {
  result: CompactResult;
  /** The folded transcript. Present whatever the result says; only meaningful to keep when `result.compacted`. */
  messages: RunMessage[];
  fold?: FoldMark;
}

/** A row already in the run's shape: plain text, and no tool call named the OpenAI way. Anything else is the pack's own row and is converted. */
function isRunRow(row: RunMessage | PackMessage): row is RunMessage {
  return typeof row.content === "string" && !("tool_calls" in row) && !("tool_call_id" in row);
}

interface PackRowMemo {
  role: RunMessage["role"];
  content: string;
  task: RunMessage["task"];
  parts: RunMessage["parts"];
  meta: RunMessage["meta"];
  toolCalls: RunMessage["toolCalls"];
  toolCallId: RunMessage["toolCallId"];
  row: PackMessage;
}

/** The packer row of each run row, kept while every field `toPackRow` reads is the same value, so an unchanged row is not rebuilt each turn. */
const PACK_ROWS = new WeakMap<RunMessage, PackRowMemo>();

/** `toPackRow(row)`, built once per unchanged row. The packer never mutates its input rows, so the kept row is safe to hand again. */
export function packRowOf(row: RunMessage): PackMessage {
  const seen = PACK_ROWS.get(row);
  if (seen && seen.role === row.role && seen.content === row.content && seen.task === row.task && seen.parts === row.parts
    && seen.meta === row.meta && seen.toolCalls === row.toolCalls && seen.toolCallId === row.toolCallId) return seen.row;
  const packed = toPackRow(row);
  PACK_ROWS.set(row, { role: row.role, content: row.content, task: row.task, parts: row.parts, meta: row.meta, toolCalls: row.toolCalls, toolCallId: row.toolCallId, row: packed });
  return packed;
}

/** Fold `rows` to the budget `options` name, summarising the dropped middle through `summarize`. */
export async function foldRows(
  rows: readonly (RunMessage | PackMessage)[],
  options: CompactOptions,
  summarize?: CompactionSummarizer,
): Promise<FoldResult> {
  // A caller may hand rows in the pack's own OpenAI shape (`tool_calls`, `tool_call_id`, `content: unknown`): they are converted to the
  // run's rows first (`toRunRow`), so a tool pair survives the fold instead of being read as a bare row.
  const packed = rows.map((row) => (isRunRow(row) ? packRowOf(row) : toPackRow(toRunRow(row))));
  const result = await compactMessages(packed as unknown as Array<Record<string, unknown>>, options, summarize);
  const fold = result.droppedMessages > 0 ? foldOf(packed, result.messages as unknown as PackMessage[]) : undefined;
  // The rows back in the run's shape are built when read: a turn whose transcript already fits never reads them.
  let messages: RunMessage[] | undefined;
  return {
    result,
    get messages(): RunMessage[] {
      return (messages ??= result.messages.map(toRunRow));
    },
    ...(fold ? { fold } : {}),
  };
}
