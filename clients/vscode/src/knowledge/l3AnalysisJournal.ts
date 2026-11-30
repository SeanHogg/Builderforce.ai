/**
 * What the shared L3 analysis journals (`knowledgeJournal.ts`): which cache key an ask had, why a run RAN (the question "why did
 * it analyse again?"), and one line per finished run naming each tool's verdict. Pure but for a small per-root memory of the
 * last key and keep, so the reason a run happened can be told.
 */

import type { TimedToolEntry } from "@builderforce/agent-tools";
import type { WorkspaceExtracted } from "@builderforce/agent-tools/knowledge";
import { journal, type JournalFields } from "./knowledgeJournal";

export type RunWhy = "first-ask" | "tree-changed" | "partial-expired" | "not-kept" | "evicted";
export type AnalysisOutcome = "hit" | "joined" | "ran" | "fresh" | "stopped" | "failed";

interface Last { key: string | null; keep: boolean | number }
const lastOf = new Map<string, Last>();

/** The key as the report shows it: the first 12 characters of the tree's sha, then the scope. */
export function keyLabel(key: string | null): string {
  if (key === null) return "unidentified";
  const [sha = "", ...scope] = key.split("|");
  return [sha.slice(0, 12), ...scope].join("|");
}

/** Why a run happened for `rootId` under `key`, from what this session last recorded for the root. */
export function whyRan(rootId: string, key: string | null): RunWhy {
  const last = lastOf.get(rootId);
  if (!last) return "first-ask";
  if (last.key !== key) return "tree-changed";
  if (typeof last.keep === "number") return "partial-expired";
  return last.keep === false ? "not-kept" : "evicted";
}

/** Remembers what a finished run's key and keep were (a stopped or failed run: not kept). */
export function recordRun(rootId: string, key: string | null, keep: boolean | number): void {
  lastOf.set(rootId, { key, keep });
}

/** One field per tool, `name=status[:ms]` or `name=status(reason)[:ms]` (ms = the tool's wall time), plus `truncated` and `keep`. Only fields that exist are included. */
export function toolFields(result: WorkspaceExtracted, keep: boolean | number): JournalFields {
  const fields: JournalFields = {};
  for (const tool of result.snapshot?.tools ?? []) {
    const { reason: detail, ms } = tool as TimedToolEntry & { reason?: string };
    const verdict = detail ? `${tool.status}(${detail})` : tool.status;
    fields[tool.name] = typeof ms === "number" ? `${verdict}:${Math.round(ms)}` : verdict;
  }
  if (result.snapshot?.truncated) fields.truncated = true;
  fields.keep = keep;
  return fields;
}

/** Journals one finished run's tool verdicts (`analysis-tools`). */
export function journalTools(rootId: string, result: WorkspaceExtracted, keep: boolean | number): void {
  journal("analysis-tools", { rootId, ...toolFields(result, keep) });
}

/** Forget the per-root memory (tests). */
export function forgetAnalysisJournal(): void {
  lastOf.clear();
}
