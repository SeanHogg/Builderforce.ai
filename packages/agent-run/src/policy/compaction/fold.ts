/**
 * policy/compaction/fold - ONE fold of a transcript, and what it stands for.
 *
 * The compaction hook (a run's own transcript) and a surface that folds a transcript of its own outside a run (a manual `/compact`
 * of a stored session) both fold through {@link foldRows}: `compactMessages` over the packer's rows, and the fold's memory note with
 * how many rows it covers, so a surface making the fold durable keeps from the right place.
 *
 * No `node:*` imports, no DOM: this file is compiled into the Worker, the browser and Node.
 */

import { compactMessages, type CompactOptions, type CompactResult, type CompactionSummarizer } from "./compact.js";
import type { PackMessage } from "./pack.js";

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

/** A fold: the compaction's result and, when rows were dropped, what the fold stands for. */
export interface FoldResult {
  result: CompactResult;
  fold?: FoldMark;
}

/** Fold `rows` to the budget `options` name, summarising the dropped middle through `summarize`. */
export async function foldRows(
  rows: readonly PackMessage[],
  options: CompactOptions,
  summarize?: CompactionSummarizer,
): Promise<FoldResult> {
  const result = await compactMessages(rows as unknown as Array<Record<string, unknown>>, options, summarize);
  const fold = result.droppedMessages > 0 ? foldOf(rows, result.messages as unknown as PackMessage[]) : undefined;
  return { result, ...(fold ? { fold } : {}) };
}
