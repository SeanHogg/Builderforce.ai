/**
 * The VSIX durable local-first store's CONTRACT: what `createDurableLocalFirstStore` returns and
 * takes. Split out of `durableLocalFirstStore.ts`, which re-exports all of it.
 */

import {
  INDEXEDDB_REDACTION_RULE,
  type AnyRecordPartition,
  type JournalCompactionPolicy,
  type LocalFirstSnapshot,
  type LocalFirstStore,
} from "@builderforce/local-first";
import type { LocalFirstFileLockOptions } from "./localFirstLock";
import type { CompactionBackoff } from "./localFirstCompactionBackoff";
import type { JournalStageTiming } from "./localFirstJournalTypes";
import type { LocalFirstView } from "./localFirstView";

/** Journal-backed store. `local-first-v1.json` is a cache written by `flush()`, not the commit. */
export interface DurableLocalFirstStore extends LocalFirstStore {
  flush(): Promise<void>;
  /**
   * `read`, answered as soon as the journal's state is in memory — it does not wait for the open's promotion, merges,
   * retirement or folds, and it skips the tail catch-up until the open is done. For a list a person is waiting on (the chat
   * history), never for a read that must see the open's own writes.
   */
  readWhenLoaded: LocalFirstStore["read"];
  readonly snapshotFile: string;
  readonly journalFile: string;
  /**
   * The committed state WITHOUT cloning its rows (`export` clones every row, megabytes once a store
   * holds a whole chat history). Read-only and valid until the next commit: derive from it, never
   * mutate or retain a row. What the rail and the sync summary read their statuses from.
   */
  view(): Promise<LocalFirstView>;
  syncFacts(): Promise<Pick<LocalFirstView, "events" | "receipts" | "conflicts">>;
  /**
   * Only snapshot eligible to be uploaded or logged.
   * Rule: `VSIX_LOCAL_FIRST_REDACTION_RULE`, which is `INDEXEDDB_REDACTION_RULE`.
   */
  exportForUploadOrLog(): Promise<LocalFirstSnapshot>;
  /**
   * Drop the in-memory rows of every loaded partition of `entityType` (a partitioned store only): the next read
   * of one loads it again. A housekeeping pass that had to read many partitions calls it so they are not kept.
   */
  releasePartitions?(entityType: string): void;
}

/**
 * Stated redaction rule for this surface. Identical to the IndexedDB adapter:
 * only `exportForUploadOrLog()` may leave the device. Not a second policy.
 */
export const VSIX_LOCAL_FIRST_REDACTION_RULE = INDEXEDDB_REDACTION_RULE;

export interface DurableLocalFirstStoreOptions {
  /** Awaited before the first commit (the device id becoming durable, G04). */
  beforeWrite?: Promise<void>;
  /** Overrides the shared compaction thresholds (tests). */
  compaction?: Partial<JournalCompactionPolicy>;
  /** Acknowledged events that fold a new base whatever the tail measures (default 20,000; tests). */
  compactAfterAcknowledged?: number;
  lock?: LocalFirstFileLockOptions;
  /** Pause between failed compactions (default: real clock, 30 s doubling to 15 min). Tests inject one. */
  compactionBackoff?: CompactionBackoff;
  /** A cache write or a compaction failed after the commit was durable. Default `console.warn`. */
  onBackgroundError?: (error: unknown) => void;
  /** A commit took longer than 250 ms: how long, the size of the frame it appended, and its per-stage breakdown (`localFirstCommitStages.ts`). */
  onSlowCommit?: (ms: number, frameBytes: number, stages: string) => void;
  /**
   * Stage timings for the first import and every commit. Off by default (zero overhead);
   * `localFirstStore.ts` fills it from the `BUILDERFORCE_LOCAL_FIRST_PERF` env flag.
   */
  onStageTiming?: (timing: JournalStageTiming) => void;
  /**
   * The record types stored one journal file per home (`defineRecordPartition`, AE-G031). With none, the store
   * is v3 exactly as it was. With some it uses `local-first-v4.journal` and `local-first-v4.partitions/`; the
   * first open cuts v4 out of an existing v3 (`localFirstV4Migration.ts`).
   */
  partitions?: readonly AnyRecordPartition[];
  /**
   * Which of `partitions` are ACTIVE given the types the loaded journal already declares (default: all). A type that is
   * not active is neither routed nor declared, and its rows stay ordinary rows in main (`activePartitions`).
   */
  activePartitions?: (declaredInJournal: ReadonlySet<string>) => readonly AnyRecordPartition[];
  /** Overrides each partition's own compaction thresholds (tests). */
  partitionCompaction?: Partial<JournalCompactionPolicy>;
  /**
   * Persist the declaration of every declared partition and move main's rows of those types into their
   * partitions (`localFirstPartitionPromotion.ts`). Default `PARTITION_PROMOTION_ENABLED` (ON since the 2026-12-13 CONTRACT push; it was
   * false until then because an older VSIX cannot write a type the journal declares partitioned). Routing is unaffected.
   */
  partitionPromotion?: boolean;
  /** Delay before promotion retry number `failures` after a failed one (default: 5 s doubling to 15 min). Tests inject one. */
  promotionRetryDelayMs?: (failures: number) => number;
}
