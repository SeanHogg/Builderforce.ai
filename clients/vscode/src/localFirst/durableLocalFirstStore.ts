/**
 * The VSIX host's durable local-first store over a directory (G03/G26).
 *
 * Commit boundary for writes this store owns: a transaction is one journal frame — a
 * delta of just the rows (and sync events) the callback put/appended — fsynced to
 * `local-first-v3.journal` before the promise resolves. Transactions that queue up together share one lock hold
 * and one fsync (`localFirstGroupCommit.ts`); none resolves before that fsync. A commit costs O(rows it changed);
 * it never exports, encodes or listens to the whole store. `local-first-v1.json` is a cache
 * written only by `flush()`: deleting it does not drop committed rows, and a corrupt one
 * is moved aside.
 *
 * Every commit runs under the cross-process file lock (`localFirstLock.ts`) and first
 * catches up with whatever another window committed since this process last saw the
 * journal — a positional read of the new tail, applied as deltas (`localFirstJournalIo.ts`).
 * Only a different file (another window compacted) costs a full reload. The journal's tail
 * is compacted on the shared `shouldCompactJournal` policy, OFF the commit path: after a
 * commit resolves, a compaction job is queued on the same serial queue (this window's commits
 * wait for it; other windows do not). It streams the store as small frames WITHOUT the
 * cross-window lock, then holds the lock only to catch up the tail and rename.
 *
 * This file only WIRES the parts, each of which owns one concern:
 *
 *   the serial queue, the lock, lock-free reads   `localFirstCommitLane.ts`
 *   batching transactions into one fsync          `localFirstGroupCommit.ts`
 *   memory following the journal file             `localFirstJournalSync.ts`
 *   the open and what it queues                   `localFirstStoreOpen.ts`
 *   import / rebuild                              `durableLocalFirstRecovery.ts`
 *   when the journal compacts                     `localFirstCompactionScheduler.ts`
 *   per-stage timings                             `localFirstCommitStages.ts`
 *
 * No `vscode` import: `bootVsixHost` opens the same store over a plain directory, and
 * `createVsCodeLocalFirstStore` over global storage.
 */

import nodePath from "node:path";
import {
  createMemoryLocalFirstStore,
  encodeDeltaFrame,
  encodeJournalFrame,
  redactSnapshotForUploadOrLog,
  type LocalFirstDelta,
  type LocalFirstSnapshot,
  type MemoryLocalFirstStore,
} from "@builderforce/local-first";
import type { DurableLocalFirstStore, DurableLocalFirstStoreOptions } from "./durableLocalFirstStoreContract";
import { LOCAL_FIRST_OPEN_BUSY_TIMEOUT_MS, createLocalFirstFileLock } from "./localFirstLock";
import { createOpenMerges } from "./localFirstOpenMerges";
import { createRecovery } from "./durableLocalFirstRecovery";
import { writeSnapshotCache } from "./localFirstSnapshotCacheWrite";
import { createCompactionScheduler } from "./localFirstCompactionScheduler";
import { createCompactionBackoff } from "./localFirstCompactionBackoff";
import { createNodeJournalIo, JournalAppendRollbackError } from "./localFirstJournalIo";
import { LocalFirstCommitIndeterminateError, type LoadedJournal } from "./localFirstJournalTypes";
import { LocalFirstPartitionBatch } from "./localFirstPartitionBatch";
import { createPartitionedStorage } from "./localFirstPartitionedStorage";
import { PARTITION_PROMOTION_ENABLED } from "./localFirstPartitionRegistry";
import { createPromotionGuard, type PromotionGuard } from "./localFirstPromotionGuard";
import { V4_JOURNAL_FILE } from "./localFirstPartitionNames";
import { durableStoreObservers } from "./localFirstCommitObservers";
import { createCommitLane } from "./localFirstCommitLane";
import { createCommitObservers } from "./localFirstCommitObservers";
import { createGroupCommit } from "./localFirstGroupCommit";
import { createJournalSync } from "./localFirstJournalSync";
import { createStoreOpen } from "./localFirstStoreOpen";
import { dropRetainedRows } from "./localFirstRetentionDrop";
import { VSIX_JOURNAL_RETENTION } from "./localFirstRetentionRules";

export { LocalFirstCommitIndeterminateError } from "./localFirstJournalTypes";

export const SNAPSHOT_FILE = "local-first-v1.json";
export const LOCK_FILE = "local-first-v1.lock";

/** How long `readWhenLoaded` lets the rest of the open run before it answers from the adopted state. */
const OPEN_GRACE_MS = 1_500;

/** A commit slower than this is reported through `onSlowCommit`. */
const SLOW_COMMIT_MS = 250;

// The store's contract (what it returns and takes) lives in `durableLocalFirstStoreContract.ts`.
export { VSIX_LOCAL_FIRST_REDACTION_RULE, type DurableLocalFirstStore, type DurableLocalFirstStoreOptions } from "./durableLocalFirstStoreContract";

export function createDurableLocalFirstStore(
  directory: string,
  options: DurableLocalFirstStoreOptions = {},
): DurableLocalFirstStore {
  const snapshotFile = nodePath.join(directory, SNAPSHOT_FILE);
  const { stages, onBackgroundError } = durableStoreObservers(options);
  // Declared partitions make this a v4 store (`local-first-v4.journal` + partition files); none leaves it v3.
  const io = createNodeJournalIo(directory, { onStageTiming: stages.sink, onBackgroundError, ...(options.partitions?.length ? { fileName: V4_JOURNAL_FILE } : {}) });
  const lock = createLocalFirstFileLock(nodePath.join(directory, LOCK_FILE), options.lock);
  const beforeWrite = options.beforeWrite ?? Promise.resolve();
  const compactionBackoff = options.compactionBackoff ?? createCompactionBackoff();
  // An open or import holds the lock far longer than a commit does (a measured 3.3 s import).
  const openWaitMs = options.lock?.busyTimeoutMs ?? LOCAL_FIRST_OPEN_BUSY_TIMEOUT_MS;
  // EXPAND/CONTRACT: routing a partitioned store is always on; moving rows and persisting declarations follow the flag (ON since 2026-12-13).
  const promotionEnabled = options.partitionPromotion ?? PARTITION_PROMOTION_ENABLED;
  const partitioned = options.partitions?.length
    ? createPartitionedStorage({ directory, partitions: options.partitions, ...(options.activePartitions ? { select: options.activePartitions } : {}), lock, openWaitMs, onBackgroundError, declareAll: promotionEnabled, ...(options.partitionCompaction ? { compaction: options.partitionCompaction } : {}) })
    : undefined;
  const observers = createCommitObservers(onBackgroundError);
  let quiet = false;
  let dirty = false;
  let lastFrameBytes = 0;
  /** Where the transaction in flight's frame landed in the journal, once it has (unsynced). */
  let appendedAt: number | undefined;
  let partitionBatch: LocalFirstPartitionBatch | undefined;

  /** The delta applied to the memory store's own rows — the state a first frame must hold. */
  const snapshotAfter = (delta: LocalFirstDelta): LocalFirstSnapshot => {
    const draft = createMemoryLocalFirstStore(memory.view());
    draft.applyDelta(delta);
    return draft.view();
  };

  const memory: MemoryLocalFirstStore = createMemoryLocalFirstStore(undefined, {
    // The commit boundary: the memory store publishes the commit only after this resolves.
    onCommit: async (delta) => {
      // An empty journal opens with a whole-snapshot frame (a base); every later commit is a delta.
      const first = io.frames() === 0 && !partitionBatch?.size;
      const frame = await stages.timed("commit.serialize", async () => {
        partitioned?.declare(delta, first); // a store's first commit carries every declaration (none is written at open)
        // A partitioned commit first appends its partition frames, then returns the main frame (the commit point).
        return partitionBatch ? await partitionBatch.prepare(delta, first, snapshotAfter) : first ? encodeJournalFrame(snapshotAfter(delta)) : encodeDeltaFrame(delta);
      }, (built) => `${built.byteLength} bytes`);
      lastFrameBytes = frame.byteLength;
      const offset = io.committedBytes();
      // UNSYNCED: the group commit's one fsync is this frame's commit point; the caller is told only after it.
      if (!partitionBatch) {
        await io.append(frame, { sync: false });
        appendedAt = offset;
      }
      partitioned?.commit.committed(delta);
      compaction.noteCommit(delta);
    },
    ...(partitioned ? { partitions: partitioned.partitions, loader: partitioned.loader } : {}),
  });
  memory.subscribe((change) => { if (!quiet) observers.changed(change); });

  const rawSync = createJournalSync({
    io, memory, partitioned, stages,
    setQuiet: (silent) => { quiet = silent; },
    rebuildCorrupt: (loaded, held) => recovery.rebuildCorrupt(loaded, held),
  });

  // Every adopted journal is also "the state is in memory": a read waits for THAT, not for the rest of the open.
  const sync = { ...rawSync, adopt: (loaded: LoadedJournal, silent: boolean): void => { rawSync.adopt(loaded, silent); open.markLoaded(); } };

  // The one-time v2 import, the damaged-v3 rebuild and the pre-v3 copy's retirement (`durableLocalFirstRecovery.ts`).
  const recovery = createRecovery({
    directory, snapshotFile, io, lock, openWaitMs, onBackgroundError, adopt: sync.adopt, replaceMemory: sync.replaceMemory,
    ...(partitioned ? { prepareSnapshot: partitioned.prepareSnapshot, retireExtra: partitioned.retire } : {}),
  });

  /** During the open: hold the cross-window lock, caught up with the journal (still unpublished — see `CommitLane`). */
  const underOpenLock = async <T,>(work: () => Promise<T>): Promise<T> => {
    await lock.acquire(openWaitMs);
    try {
      await sync.refreshForCommit();
      return await work();
    } finally {
      await lock.release();
    }
  };

  /** During the open, under its lock: one frame appended and applied. */
  const commitOpenDelta = async (delta: LocalFirstDelta): Promise<void> => {
    if (partitioned) {
      await io.append(await partitioned.commit.prepare(await partitioned.complete(delta), io.frames() === 0, snapshotAfter));
      partitioned.commit.committed(delta);
    } else {
      await io.append(encodeDeltaFrame(delta));
    }
    memory.applyDelta(delta);
    dirty = true;
  };

  // The v2 merge and the one-time event-backlog migration, as ordinary commits under the lock (`localFirstOpenMerges.ts`).
  const { mergeLegacyWrites, migrateBacklog } = createOpenMerges({
    directory, journalFile: io.journalFile, view: () => memory.view(), partitioned,
    underOpenLock, commitOpenDelta, onBackgroundError,
  });

  // The serial queue, the cross-window lock and the lock-free reads (`localFirstCommitLane.ts`).
  const lane = createCommitLane({
    directory, lock, io, stages, sync,
    ensureOpen: () => open.ensureOpen(),
    ...(partitioned ? { promoteAfterRefresh: () => promotion!.promoteAfterRefresh() } : {}),
  });

  // A failed promotion never fails the store (it is reported, retried, and blocks compaction); see `localFirstPromotionGuard.ts`.
  const promotion: PromotionGuard | undefined = partitioned && createPromotionGuard({
    storage: partitioned, enabled: promotionEnabled, isOpen: () => open.isOpen(), report: onBackgroundError,
    compactNow: () => compaction.compactNow(), compactAfterOpen: () => open.compactAfterOpen(),
    retry: () => lane.serialized(() => lane.exclusive(async () => undefined)),
    ...(options.promotionRetryDelayMs ? { retryDelayMs: options.promotionRetryDelayMs } : {}),
  });

  partitioned?.bind({
    memory, serialized: lane.serialized, exclusive: lane.exclusive, commitOpenDelta, underOpenLock,
    refreshMain: () => (open.isOpen() ? lane.refreshForRead() : Promise.resolve()),
    journalStarted: () => io.frames() > 0,
  });

  // WHEN the journal compacts (tail policy, a drained queue, a migration): `localFirstCompactionScheduler.ts`.
  // `flush()` waits for a queued compaction.
  const compaction = createCompactionScheduler({
    io, view: () => memory.view(), exclusive: lane.exclusive, serialized: lane.serialized, backoff: compactionBackoff, onBackgroundError,
    ...(partitioned ? { partitions: partitioned.compactor() } : {}),
    ...(promotion ? { blocked: promotion.blocked, onBlocked: promotion.onBlocked } : {}),
    dropReceipts: (eventIds) => { memory.applyDelta({ prunedReceipts: [...eventIds] }); },
    retention: VSIX_JOURNAL_RETENTION,
    dropRecords: (rows) => dropRetainedRows(memory, rows),
    ...(options.compaction ? { policy: options.compaction } : {}),
    ...(options.compactAfterAcknowledged !== undefined ? { compactAfterAcknowledged: options.compactAfterAcknowledged } : {}),
  });

  // The open: v4 cut, load (or import / rebuild), promotion, merges, retirement (`localFirstStoreOpen.ts`).
  const open = createStoreOpen({
    directory, snapshotFile, io, partitioned, stages, recovery, adopt: sync.adopt,
    promotion: () => promotion, mergeLegacyWrites, migrateBacklog, compaction: () => compaction, onBackgroundError,
  });

  // A failed rollback leaves the journal's end uncertain. Block writes/flush until a full batch rollback recovers it.
  let recoveryError: Error | undefined;
  const indeterminate = (offset: number, cause: unknown, rollbackError: unknown): never => {
    recoveryError = new LocalFirstCommitIndeterminateError(io.journalFile, offset, cause, rollbackError);
    onBackgroundError(recoveryError);
    throw recoveryError;
  };
  const cutBack = async (offset: number, cause: unknown): Promise<void> => {
    try {
      await io.truncate(offset);
      await sync.refreshForCommit();
      recoveryError = undefined;
    } catch (error) {
      indeterminate(offset, cause, error);
    }
  };

  // Every transaction: queued, run in a batch under ONE lock hold, made durable by ONE fsync (`localFirstGroupCommit.ts`).
  let batchStart = 0;
  let batchFrameBytes = 0;
  const reloadBatchBase = async (): Promise<void> => { sync.adopt(await io.load(), true); };
  const groupCommit = createGroupCommit({
    serialized: lane.serialized,
    async hold(body) {
      if (recoveryError) throw recoveryError;
      // The open is the open's cost (`import.open`), never this commit's: it runs BEFORE the stages start.
      await open.ensureOpen();
      stages.begin();
      const began = Date.now();
      await lane.exclusive(async () => {
        await beforeWrite;
        batchStart = io.committedBytes();
        batchFrameBytes = 0;
        partitionBatch = partitioned && new LocalFirstPartitionBatch(directory, partitioned.commit);
        try {
          await observers.duringBatch(body);
        } finally {
          partitionBatch = undefined;
        }
        // Slow = the whole batch: lock wait, refresh / reload, promotion, the transactions, then the one fsync.
        const wholeCommit = Date.now() - began;
        if (wholeCommit > SLOW_COMMIT_MS) options.onSlowCommit?.(wholeCommit, batchFrameBytes, stages.summary());
        const compactStart = Date.now();
        compaction.schedule();
        stages.sink({ stage: "commit.compact-check", ms: Date.now() - compactStart });
      });
    },
    async apply(run) {
      if (recoveryError) throw recoveryError;
      lastFrameBytes = 0;
      appendedAt = undefined;
      const previousFrames = partitionBatch?.size ?? 0;
      let result: Awaited<ReturnType<typeof run>>;
      try {
        // The transaction's OWN time (the callback and publishing it); serialize, write and fsync report themselves.
        result = await stages.timed("commit.total", run, () => `${lastFrameBytes} byte frame`);
      } catch (error) {
        // Its frame LANDED but the transaction failed after it (publishing it threw). Its caller is told it failed, so
        // the frame must not ride the batch's fsync into the journal: cut it, and memory reloads what is on disk.
        const rollbackFrom = error instanceof JournalAppendRollbackError ? error.offset : appendedAt;
        if (rollbackFrom !== undefined) await cutBack(rollbackFrom, error);
        if (partitionBatch && partitionBatch.size > previousFrames) {
          try {
            await partitionBatch.undoLast(reloadBatchBase, delta => {
              quiet = true;
              try { memory.applyDelta(delta); } finally { quiet = false; }
            });
          } catch (rollbackError) {
            indeterminate(batchStart, error, rollbackError);
          }
        }
        throw error;
      }
      const wrote = lastFrameBytes > 0;
      if (wrote) {
        dirty = true;
        batchFrameBytes += lastFrameBytes;
      }
      return { result, wrote };
    },
    async barrier() {
      if (recoveryError) throw recoveryError;
      await partitionBatch?.appendAfterPartitionBarriers(io);
      await io.sync();
    },
    rollback: async (cause) => {
      if (!partitionBatch || io.committedBytes() !== batchStart || cause instanceof JournalAppendRollbackError) {
        await cutBack(batchStart, cause);
      } else {
        try {
          await reloadBatchBase();
          recoveryError = undefined;
        } catch (error) {
          indeterminate(batchStart, cause, error);
        }
      }
    },
    report: onBackgroundError,
  });

  const refreshForRead = async (): Promise<void> => {
    if (recoveryError) throw recoveryError;
    await lane.refreshForRead();
    if (recoveryError) throw recoveryError;
  };
  const store: DurableLocalFirstStore = {
    snapshotFile,
    journalFile: io.journalFile,
    async read(work) {
      await refreshForRead();
      return memory.read(work);
    },
    async readWhenLoaded(work) {
      // A read that needs the journal's state in memory, not the open's housekeeping (promotion, merges, retirement,
      // folds): the chat history list is one, and a 100 MB import must not hold it behind a migration it does not need.
      await open.ensureLoaded();
      // A SHORT open (the usual one) finishes within the grace, so the read sees its merges and moves exactly as `read` does;
      // a long one (a first import of a huge journal) is not waited for.
      let grace: ReturnType<typeof setTimeout> | undefined;
      await Promise.race([open.whenSettled(), new Promise<void>((resolve) => { grace = setTimeout(resolve, OPEN_GRACE_MS); })]);
      clearTimeout(grace);
      if (open.isOpen()) await refreshForRead();
      return memory.read(work);
    },
    transact(work) {
      return groupCommit.submit(() => memory.transact(work));
    },
    async export() {
      await refreshForRead();
      return memory.export();
    },
    async syncFacts() {
      await refreshForRead();
      return memory.syncFacts();
    },
    async view() {
      await refreshForRead();
      return memory.view();
    },
    /** Upload/log boundary. The rule is VSIX_LOCAL_FIRST_REDACTION_RULE. */
    async exportForUploadOrLog() {
      return redactSnapshotForUploadOrLog(await store.export());
    },
    subscribe: observers.subscribe,
    releasePartitions(entityType) {
      partitioned?.release(entityType);
    },
    async flush() {
      await open.whenSettled(); // the open's own housekeeping (and the folds it queues) is part of "everything settled" too
      // A compaction queued by the last commit is part of "everything settled".
      let settled: Promise<unknown>;
      do {
        settled = lane.settled();
        await settled;
      } while (settled !== lane.settled());
      if (recoveryError) throw recoveryError;
      if (!dirty) return;
      dirty = false;
      await writeSnapshotCache(snapshotFile, memory.view()).catch(onBackgroundError);
    },
  };
  return store;
}
