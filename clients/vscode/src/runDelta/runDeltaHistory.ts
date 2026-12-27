/**
 * A repository's run delta HISTORY on this device (PRD 41 §C11.3): its stored `run-delta` records, read through the
 * repository index (never a scan of every delta), projected to the engine's own `RunDeltaSummary` — the same rows the web
 * lists from `/api/projects/:id/run-deltas`, so the ONE history view renders both. Newest first, at most `limit`.
 *
 * The webview names the repository as the card does (`repo`: remote URL, else the local root); the index key is its synced
 * identity ({@link syncedRepository}), so a local root never has to leave the host to be looked up.
 *
 * The standards ledger (`RunDeltaSummary.standards`) is computed from the stored delta against the CURRENT
 * `ENGINEERING_STANDARDS` registry: the local `run-delta` record stores the delta, not its summary (the server stores the ledger
 * computed at import instead — migration 1421). No reviewer answers reach it here, so every reviewed standard reads `pending`
 * ("none failing (N awaiting review)", never "all passing").
 *
 * Only the rows the read returns are summarized (newest `limit`, ordered from the record alone), and each summary is kept per
 * record VERSION and per registry ({@link summaryOf}): a repeated history read re-derives nothing, a revised record (a new
 * version) is summarized afresh, and a changed registry (a new array) starts its own memo, so a stale ledger is never served.
 */

import { ENGINEERING_STANDARDS, type EngineeringStandard } from "@builderforce/agent-tools";
import { Lru } from "@builderforce/code/cache";
import { scanByIndex, type LocalFirstStore, type LocalRecord } from "@builderforce/local-first";
import { summarizeRunDelta, type RunDeltaSummary } from "@builderforce/agent-tools/run-delta";
import { isMeasuredDelta, RUN_DELTAS_BY_REPOSITORY, syncedRepository, type RunDeltaRecordValue } from "./runDeltaRecords";

/** The most rows one request returns. */
export const MAX_HISTORY = 200;
export const DEFAULT_HISTORY = 50;

/** How many record versions' summaries are kept per registry: a few full histories' worth, so an open panel re-reads for free. */
const MEMO_ENTRIES = MAX_HISTORY * 4;

/** The summaries already derived, per standards registry, keyed by record version ({@link summaryOf}). Read-only to callers. */
const SUMMARIES = new WeakMap<readonly EngineeringStandard[], Lru<RunDeltaSummary>>();

type DeltaRow = Readonly<LocalRecord<RunDeltaRecordValue>>;

/**
 * The record's summary against `standards`, derived once per record version. The key is every input the summary reads besides
 * the registry: the record's id, version and last write (a revision bumps them), the delta's content digest, and the meta the
 * summary copies (`occurredAt` as `computedAt`, the repository and the mode) — so two stores holding the same record id never
 * share a summary.
 */
function summaryOf(row: DeltaRow, standards: readonly EngineeringStandard[]): RunDeltaSummary {
  let memo = SUMMARIES.get(standards);
  if (!memo) SUMMARIES.set(standards, (memo = new Lru<RunDeltaSummary>(MEMO_ENTRIES)));
  const value = row.payload;
  const key = [row.id, row.version, row.updatedAt, row.occurredAt, value.delta.digest, value.repository, value.mode].join("\u0000");
  return memo.get(key) ?? memo.set(key, summarizeRunDelta(value.delta, {
    repoKey: value.repository, surface: "vscode", mode: value.mode, computedAt: row.occurredAt, standards,
  }));
}

export async function readRunDeltaHistory(store: LocalFirstStore, query: { repo: string; limit?: number }): Promise<RunDeltaSummary[]> {
  if (!query.repo) return [];
  const limit = Math.max(1, Math.min(MAX_HISTORY, Math.floor(query.limit ?? DEFAULT_HISTORY)));
  const repository = syncedRepository(query.repo);
  const rows: DeltaRow[] = [];
  await store.read(async (tx) => {
    await scanByIndex<RunDeltaRecordValue>(tx, RUN_DELTAS_BY_REPOSITORY, repository, (row) => {
      const value = row.payload;
      if (row.deletedAt || !isMeasuredDelta(value?.delta)) return;
      rows.push(row);
    });
  });
  // The summary's own order (`computedAt` = the record's `occurredAt`, then its run id), taken from the record before any
  // summary is derived, so only the returned rows are summarized.
  return rows
    .sort((a, b) => b.occurredAt.localeCompare(a.occurredAt) || a.payload.delta.runId.localeCompare(b.payload.delta.runId))
    .slice(0, limit)
    .map((row) => summaryOf(row, ENGINEERING_STANDARDS));
}
