/**
 * Binds the ONE duplicates measurement (`duplicatesTier.ts`) to the L3 analyze port, beside the tools: it starts in parallel
 * with them, on its own budget, and its result is merged into whatever the tools return, including a tier that is all
 * `failed` / `timeout` (a session budget that ran out, a tool that threw). A completed measurement is never discarded because a
 * slow tool was.
 *
 * Where it starts depends on who binds it. A SESSION delta wraps the tools AFTER their queue wait (`queuedAnalyze`), so the
 * measurement starts at once, outside the L3 queue, and its budget is derived from the session's deadline
 * (`duplicatesBudgetMs`) so it always lands before the session budget the stop race waits on. Phase 2 of a RUN (`deltaL3`,
 * `runDeltaHost.ts`) wraps the tools INSIDE the queued task, so there the measurement starts when the queue reaches the task
 * (it waits behind the L3 gate with the tools) and has no deadline: its own ceiling bounds it.
 */

import { ANALYZER_TOOLS, type AnalyzerResult, type ConsolidationIntent } from "@builderforce/agent-tools/run-delta";
import type { PreparedDelta } from "../preparedPorts";
import { duplicatesBudgetMs, duplicatesOnOwnBudget } from "./duplicatesTier";
import { failedTier } from "./l3Phase";
import type { PreparedAnalyzers } from "./repoAnalyzers";
import { runContextOf } from "./sideContext";

/**
 * The L3 analyze port (`L3Scheduler.analyze`). `deadlineAt` (epoch ms) is the session budget's end: the duplicates measurement is
 * given what is left of it, minus the recompute headroom. Absent (a run's phase 2): the measurement's own ceiling.
 */
export type AnalyzeTier = (
  root: string, prepared: PreparedDelta, signal: AbortSignal, intent?: ConsolidationIntent, deadlineAt?: number,
) => Promise<PreparedAnalyzers>;

const isDuplicates = (r: AnalyzerResult): boolean => r.tool === ANALYZER_TOOLS.duplicates;

const sideRows = (rows: readonly AnalyzerResult[], from: readonly AnalyzerResult[]): AnalyzerResult[] => {
  const dup = from.find(isDuplicates);
  return dup ? [...rows.filter((r) => !isDuplicates(r)), dup] : [...rows];
};

/** `tier` with the duplicates rows of `from` (a side without one keeps its own). Pure. */
export const keepDuplicates = (tier: PreparedAnalyzers, from: PreparedAnalyzers): PreparedAnalyzers =>
  ({ before: sideRows(tier.before, from.before), after: sideRows(tier.after, from.after) });

/** Both sides' duplicates results for a run's in-run files. Never rejects: a failure is a `failed` result. */
export async function measureDuplicates(
  root: string, prepared: PreparedDelta, signal: AbortSignal, onError: (error: unknown) => void, intent?: ConsolidationIntent,
  deadlineAt?: number,
): Promise<PreparedAnalyzers> {
  try {
    const ctx = await runContextOf(root, prepared);
    const changed = prepared.input.files.filter((f) => f.attribution !== "outside-run").map((f) => f.path).sort();
    // The budget is taken once the context is read: that wait (git's universe) is part of what the deadline leaves.
    const { before, after } = await duplicatesOnOwnBudget(ctx, changed, signal, duplicatesBudgetMs(deadlineAt), undefined, intent);
    return { before: [before], after: [after] };
  } catch (error) {
    onError(error);
    const failed = failedTier("analyzer-threw");
    return { before: failed.before.filter(isDuplicates), after: failed.after.filter(isDuplicates) };
  }
}

/** `analyze` plus the duplicates measurement, run beside it (not behind it). Never rejects. */
export function withDuplicates(analyze: AnalyzeTier, onError: (error: unknown) => void, defaultIntent?: ConsolidationIntent): AnalyzeTier {
  return async (root, prepared, signal, intent, deadlineAt) => {
    const duplicates = measureDuplicates(root, prepared, signal, onError, intent ?? defaultIntent, deadlineAt);
    let tier: PreparedAnalyzers;
    try {
      tier = await analyze(root, prepared, signal, intent, deadlineAt);
    } catch (error) {
      onError(error);
      tier = failedTier(signal.aborted ? "timeout" : "analyzer-threw");
    }
    return keepDuplicates(tier, await duplicates);
  };
}
