/**
 * The durable store's OPEN (split from `durableLocalFirstStore.ts`): the one-time work before the first read or commit —
 * cut v4 out of v3, load the journal (or import / rebuild), move rows of a declared type into their partitions, merge what
 * an old window wrote, retire old formats — and what is queued once it has resolved (a fold of main, or of what retention
 * forgets). Opened at most once; a failed open is forgotten so the next call tries again. No `vscode` import.
 */

import { checkSnapshotCache, hasLegacyState, removeOrphanedTemporaries } from "./localFirstMigration";
import type { CommitStages } from "./localFirstCommitStages";
import { yieldToEventLoop } from "./localFirstEventLoop";
import type { LoadedJournal, NodeJournalIo } from "./localFirstJournalTypes";
import type { CompactionScheduler } from "./localFirstCompactionScheduler";
import type { PartitionedStorage } from "./localFirstPartitionedStorage";
import type { PromotionGuard } from "./localFirstPromotionGuard";
import type { Recovery } from "./durableLocalFirstRecovery";

export interface StoreOpenPorts {
  directory: string;
  snapshotFile: string;
  io: NodeJournalIo;
  partitioned: PartitionedStorage | undefined;
  stages: CommitStages;
  recovery: Pick<Recovery, "importLegacy" | "retirePreV3Snapshot">;
  adopt(loaded: LoadedJournal, silent: boolean): void;
  /** Built after the open's ports (it needs the lane), so it is asked for lazily. */
  promotion(): PromotionGuard | undefined;
  mergeLegacyWrites(): Promise<void>;
  /** Returns whether the event backlog was migrated (the slim state is then folded into a new base). */
  migrateBacklog(): Promise<boolean>;
  compaction(): Pick<CompactionScheduler, "compactNow" | "compactIfRetained">;
  onBackgroundError(error: unknown): void;
}

export interface StoreOpen {
  /** Never call this while holding the lock: an import takes it. */
  ensureOpen(): Promise<void>;
  /**
   * Resolves once the journal's state is IN MEMORY (adopted) — before the promotion, the merges, the retirement and the
   * folds the open still runs. A pure read (the chat history list) needs nothing more, so it never waits on them; it
   * rejects only if the open fails before any state is adopted. Starts the open if nobody has.
   */
  ensureLoaded(): Promise<void>;
  /** The open in flight, if one started (its failure is the caller's of `ensureOpen`, not of this): what `flush` settles first. */
  whenSettled(): Promise<void>;
  /** A journal was adopted into memory (the store calls it from every `adopt`). */
  markLoaded(): void;
  /** The open has resolved. */
  isOpen(): boolean;
  /** Fold main right after the open (a promotion that moved rows, or a migrated backlog). */
  compactAfterOpen(): void;
}

export function createStoreOpen(ports: StoreOpenPorts): StoreOpen {
  const { directory, snapshotFile, io, partitioned, stages, recovery, onBackgroundError } = ports;
  let opened: Promise<void> | undefined;
  let openDone = false;
  /** Set when the open migrated the event backlog (or moved rows): the slim state is folded into a new base right after. */
  let foldAfterOpen = false;

  const openStore = async (): Promise<void> => {
    await partitioned?.ensureV4(); // v4 absent beside a v3: cut it out of v3 (two-phase, `localFirstV4Migration.ts`)
    const loaded = await io.load(yieldToEventLoop);
    if (loaded.corrupt) {
      await recovery.importLegacy();
    } else if (loaded.state) {
      ports.adopt(loaded, true);
      // Rows of a partitioned type still in main go to their partitions (and every declaration is persisted) before
      // anything can fold main without them. A failed move does not fail the open: the store opens "promotion
      // pending" — compaction blocked, the failure reported, the move retried (`localFirstPromotionGuard.ts`).
      await ports.promotion()?.promoteOnOpen();
      // The journal is the record, so the cache is not imported — but a small corrupt cache
      // is still moved aside here. Failing to do so must not fail the open.
      await checkSnapshotCache(snapshotFile).catch(onBackgroundError);
      await ports.mergeLegacyWrites().catch(onBackgroundError);
      await partitioned?.mergeV3().catch(onBackgroundError); // what an old window wrote to v3 after v4 was cut
      // v3 is live and healthy: the pre-v3 rollback copy only costs disk now.
      await recovery.retirePreV3Snapshot();
      if (await ports.migrateBacklog().catch((error: unknown) => { onBackgroundError(error); return false; })) foldAfterOpen = true;
    } else if (await hasLegacyState(directory, snapshotFile)) {
      await recovery.importLegacy();
    } else {
      ports.adopt(loaded, true);
    }
    await removeOrphanedTemporaries(directory);
  };

  /** Settles when this attempt's state is adopted; replaced by every new attempt (a failed open is retried). */
  let loaded: { promise: Promise<void>; resolve(): void } | undefined;
  const newLatch = (): NonNullable<typeof loaded> => {
    let resolve!: () => void;
    const promise = new Promise<void>((done) => { resolve = done; });
    return { promise, resolve };
  };

  const open: StoreOpen = {
    ensureOpen() {
      if (!opened) loaded = newLatch();
      // The stage is the open's OWN time: the loads, merges and moves inside it report themselves.
      opened ??= stages.timed("import.open", openStore).then(() => {
        loaded?.resolve();
        openDone = true;
        // After the open has resolved (the compaction's `exclusive` waits on it), never inside it.
        const compaction = ports.compaction();
        if (foldAfterOpen) {
          foldAfterOpen = false;
          compaction.compactNow();
        } else compaction.compactIfRetained();
      }).catch((error: unknown) => {
        opened = undefined;
        throw error;
      });
      return opened;
    },
    async ensureLoaded() {
      const full = open.ensureOpen();
      // The race settles on the first of: state adopted, or the whole open (which fails before adopting anything).
      await Promise.race([loaded!.promise, full]);
    },
    whenSettled: () => (opened ?? Promise.resolve()).catch(() => undefined),
    markLoaded() {
      loaded?.resolve();
    },
    isOpen: () => openDone,
    compactAfterOpen() {
      foldAfterOpen = true;
    },
  };
  return open;
}
