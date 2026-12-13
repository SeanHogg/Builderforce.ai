/**
 * WHAT the VSIX store forgets when it folds, as DATA (`applyJournalRetention`, packages/local-first). The main journal's
 * fold (`localFirstCompactionScheduler.ts`) and every partition's fold (`localFirstPartitionCompaction.ts`) read THIS
 * table. Every entry carries the reader evidence for its window.
 *
 *   project-data-snapshot  run-learning receipts (id is a JSON array, `projectDataHomeOf`; they live in the shared
 *                          `run-learning` partition) — device-only, 30 days. `claimProjectRunLearning` is the only reader:
 *                          a receipt only stops a finished run being finalized twice, and no run is re-finalized a month
 *                          on. Named snapshot rows (`<scope>:<name>`) are NOT governed: they are updated in place.
 *   run-outcome            device-only gate-ledger rows (`kind` is not 'run-outcome') — 30 days: the route report reads
 *                          `REPORT_DAYS` (= `USAGE_RETENTION_DAYS`, 30) back, and `runOutcomesSince` is its only scan.
 *                          The synced per-repository rows are NOT governed: `updateRunOutcome` labels them late.
 *
 * NOT here, on purpose: `usage` (readers SUM rows for a chat's spend; only the aggregate fold keeps those sums, and it
 * runs under PARTITION_PROMOTION_ENABLED) and `change-set` (changed-files readers scan every run with no time bound, so it
 * needs a partition, not a drop).
 */

import type { RetentionRule } from "@builderforce/local-first";
import { USAGE_RETENTION_DAYS } from "./localFirstPartitionRegistry";

const kindOf = (payload: unknown): unknown => (payload as { kind?: unknown } | null)?.kind;

export const VSIX_JOURNAL_RETENTION: readonly RetentionRule[] = [
  { entityType: "project-data-snapshot", applies: (row) => row.id.startsWith("["), maxAgeDays: USAGE_RETENTION_DAYS, sync: "device-only" },
  { entityType: "run-outcome", applies: (row) => kindOf(row.payload) !== "run-outcome", maxAgeDays: USAGE_RETENTION_DAYS, sync: "device-only" },
];
