/**
 * Everything the durable store does differently when it declares partitions (AE-G031), composed from the
 * modules that own each concern, so `durableLocalFirstStore.ts` only wires them:
 *
 *   commit protocol            `localFirstPartitionCommit.ts`
 *   loader (reads, retries)    `localFirstPartitionLoader.ts`
 *   partition compaction       `localFirstPartitionCompaction.ts`  (queued by the existing compaction scheduler)
 *   damaged partition          `localFirstPartitionRecovery.ts`
 *   v3 -> v4, import, rebuild  `localFirstV4Migration.ts`
 *   old-window v3 writes       `localFirstV4Merge.ts`
 *   retirement                 `localFirstRetire.ts`
 *   main rows -> partitions    `localFirstPartitionPromotion.ts`  (which types: `localFirstPartitionRegistry.ts`)
 *
 * With no partition declared the store never builds this: its behaviour and files are v3's, unchanged.
 * The store and this module reference each other (the memory store needs the loader, the loader needs a
 * refresh of the store), so the store `bind`s its host once its own parts exist.
 */

import nodeFs from "node:fs";
import nodePath from "node:path";
import {
  eventBacklogMigrated,
  isRecordPayloadMarker,
  partitionDeclarationOf,
  partitionTypeOf,
  stubOf,
  type AnyRecordPartition,
  type JournalCompactionPolicy,
  type LocalEntityType,
  type LocalFirstDelta,
  type LocalFirstSnapshot,
  type LocalRecord,
  type MemoryLocalFirstStore,
  type PartitionLoader,
  type RecordPartition,
} from "@builderforce/local-first";
import type { LoadedJournal } from "./localFirstJournalTypes";
import type { LocalFirstFileLock } from "./localFirstLock";
import type { RowVersions } from "./localFirstLegacyMerge";
import { createPartitionCommit, PointerTracker, type PartitionCommit } from "./localFirstPartitionCommit";
import { createPartitionCompactor, type PartitionCompactor } from "./localFirstPartitionCompaction";
import { createPartitionLoader } from "./localFirstPartitionLoader";
import { createPartitionPromotion, type PartitionPromotion } from "./localFirstPartitionPromotion";
import { createPartitionRecovery } from "./localFirstPartitionRecovery";
import { V4_JOURNAL_FILE } from "./localFirstPartitionNames";
import { reconcilePartitions } from "./localFirstPartitionRebuild";
import { retireOldFormats } from "./localFirstRetire";
import { VSIX_JOURNAL_RETENTION } from "./localFirstRetentionRules";

/** Pause before the next promotion batch runs as a commit: other windows get the lock in between. */
const PROMOTION_CONTINUE_DELAY_MS = 50;
import { migrateV3ToV4, partitionizeSnapshot, withBacklogMigrated } from "./localFirstV4Migration";
import { mergeV3Writes, type RowLookup } from "./localFirstV4Merge";

const fs = nodeFs.promises;

export interface PartitionedStorageConfig {
  directory: string;
  partitions: readonly AnyRecordPartition[];
  /**
   * Which of `partitions` are ACTIVE (route a write, get declared) given the types the loaded journal already declares.
   * Default: all of them. A selector narrows it: flag off, or an expand-only type the journal does not declare yet (`activePartitions` in `localFirstPartitionRegistry.ts`).
   */
  select?: (declaredInJournal: ReadonlySet<string>) => readonly AnyRecordPartition[];
  lock: LocalFirstFileLock;
  openWaitMs: number;
  compaction?: Partial<JournalCompactionPolicy>;
  onBackgroundError(error: unknown): void;
  /** Persist every declared type's declaration, even with no rows (`PARTITION_PROMOTION_ENABLED`). */
  declareAll: boolean;
}

/** What the store hands over once its own parts exist. */
export interface PartitionHost {
  memory: MemoryLocalFirstStore;
  serialized<T>(work: () => Promise<T>): Promise<T>;
  exclusive<T>(work: () => Promise<T>): Promise<T>;
  /** Under the open's lock: one main frame appended and applied. */
  commitOpenDelta(delta: LocalFirstDelta): Promise<void>;
  underOpenLock<T>(work: () => Promise<T>): Promise<T>;
  /** A lock-free catch-up with the main journal; a no-op while the store is still opening. */
  refreshMain(): Promise<void>;
  /** Whether the main journal holds a frame yet. */
  journalStarted(): boolean;
}

export interface PartitionedStorage {
  readonly loader: PartitionLoader;
  /** The ACTIVE partitions: a live array, re-selected whenever a journal is adopted. */
  readonly partitions: readonly AnyRecordPartition[];
  readonly pointers: PointerTracker;
  readonly commit: PartitionCommit;
  bind(host: PartitionHost): void;
  /** Built after `bind`: the scheduler's partition half. */
  compactor(): PartitionCompactor;
  /** The store adopted a loaded journal: its pointers are the tracker's now. */
  adopted(loaded: LoadedJournal): void;
  /** Before the first read: cut v4 out of v3 when v4 does not exist yet. */
  ensureV4(): Promise<void>;
  /** An open-time delta of rows (a v2 merge) gets the stubs its partitioned rows need. */
  complete(delta: LocalFirstDelta): Promise<LocalFirstDelta>;
  /**
   * The FIRST commit of an empty journal also persists every active type's declaration (lazy: a store that never commits
   * writes nothing at open). Returns the delta with `partitionDeclarations` completed; a later commit gets it back as it is.
   */
  declare(delta: LocalFirstDelta, first: boolean): LocalFirstDelta;
  /** The versions of these rows in the store, by lookup (`view().records` holds no partitioned row). */
  versionsOf(rows: LocalFirstSnapshot["records"]): Promise<RowVersions>;
  /** A snapshot an import or rebuild produced: its partitioned rows are written to partition files. */
  prepareSnapshot(snapshot: LocalFirstSnapshot): Promise<LocalFirstSnapshot>;
  /** What the event-backlog planner reads: the committed state plus the rows its candidates name, by lookup. */
  planSnapshot(): Promise<LocalFirstSnapshot>;
  mergeV3(): Promise<void>;
  retire(): Promise<void>;
  /**
   * After a journal is adopted: rows of a declared type still in main move into their partitions (AE-G077,
   * `localFirstPartitionPromotion.ts`), under the open lock. Returns the rows moved; the caller folds main after.
   */
  promote(): Promise<number>;
  /** The same, for a caller that already holds the lock with main caught up (a reload under a commit). */
  promoteLocked(): Promise<number>;
  /** Drop the loaded rows of every partition of `entityType`: the next read loads it again. */
  release(entityType: string): void;
  /** Rows of a declared type wait in main, or (promotion enabled) a declaration is not persisted yet. */
  hasPending(): boolean;
  /** Rows of a declared type wait in main: folding main would drop them. */
  hasPendingRows(): boolean;
  /** A delta applied from another window's tail: it can bring rows of a declared type. */
  observe(delta: Pick<LocalFirstDelta, "reset" | "records">): void;
  /** A whole journal was adopted. */
  observeLoaded(): void;
}

export function createPartitionedStorage(config: PartitionedStorageConfig): PartitionedStorage {
  const { directory } = config;
  const select = config.select ?? (() => config.partitions);
  // LIVE: the memory store, the commit protocol and every module below hold these arrays, so `reselect` updates them all.
  const partitions: AnyRecordPartition[] = [...select(new Set())];
  const pointers = new PointerTracker();
  let host!: PartitionHost;
  let onDamaged!: ReturnType<typeof createPartitionRecovery>;
  let compactor!: PartitionCompactor;
  let promotion!: PartitionPromotion;
  let continuing: ReturnType<typeof setTimeout> | undefined;
  const damaged: ReturnType<typeof createPartitionRecovery> = (id, pointer, reason) => onDamaged(id, pointer, reason);
  const types = partitions.map(partitionDeclarationOf);
  const byType = new Map(partitions.map((partition) => [partition.index.entityType, partition as RecordPartition]));
  const reselect = (declaredInJournal: ReadonlySet<string>): void => {
    const next = select(declaredInJournal);
    partitions.splice(0, partitions.length, ...next);
    types.splice(0, types.length, ...next.map(partitionDeclarationOf));
    byType.clear();
    for (const partition of next) byType.set(partition.index.entityType, partition as RecordPartition);
  };

  const commit = createPartitionCommit({ directory, pointers, types, onDamaged: damaged });
  const loader = createPartitionLoader({
    directory,
    pointerOf: (id) => pointers.get(id),
    refreshMain: () => host.refreshMain(),
    onDamaged: damaged,
    onBackgroundError: config.onBackgroundError,
  });

  /** Rows by lookup: a partitioned row through its stub (and `get`), any other through `get`. */
  const lookup: RowLookup = (rows) => host.memory.read(async (tx) => {
    const found = new Map<string, { version: number; home?: string | number } | undefined>();
    for (const row of rows) {
      const type = row.entityType as LocalEntityType;
      const stub = await tx.stub?.(type, row.id);
      if (stub) {
        found.set(`${row.entityType}/${row.id}`, { version: stub.version, home: stub.home });
        continue;
      }
      const present = await tx.get(type, row.id);
      found.set(`${row.entityType}/${row.id}`, present ? { version: present.version } : undefined);
    }
    return found;
  });

  return {
    loader,
    partitions,
    pointers,
    commit: {
      prepare: (delta, first, snapshotAfter) => commit.prepare(delta, first, snapshotAfter),
      committed(delta) {
        commit.committed(delta);
        promotion?.settle(delta); // a row written to its partition supersedes the main copy it held
      },
    },
    bind(bound) {
      host = bound;
      onDamaged = createPartitionRecovery({
        directory,
        pointers,
        view: () => host.memory.view(),
        serialized: host.serialized,
        exclusive: host.exclusive,
        evict: (ids) => host.memory.evictPartitions(ids),
        commitMain: (delta) => host.commitOpenDelta(delta),
        onBackgroundError: config.onBackgroundError,
      });
      compactor = createPartitionCompactor({
        directory,
        pointers,
        retention: VSIX_JOURNAL_RETENTION,
        ...(config.compaction ? { policy: config.compaction } : {}),
        exclusive: host.exclusive,
        commitMain: (delta) => host.commitOpenDelta(delta),
        onDamaged: damaged,
        onBackgroundError: config.onBackgroundError,
      });
      promotion = createPartitionPromotion({
        directory,
        partitions,
        pointers,
        memory: () => host.memory,
        commitOpenDelta: (delta) => host.commitOpenDelta(delta),
        underOpenLock: host.underOpenLock,
        report: config.onBackgroundError,
        declareAll: config.declareAll,
        journalStarted: () => host.journalStarted(),
        continueLater() {
          if (continuing) return;
          // The next batch runs as an ordinary commit (its refresh promotes one batch), after the lock was released.
          continuing = setTimeout(() => {
            continuing = undefined;
            host.serialized(() => host.exclusive(async () => undefined)).catch(config.onBackgroundError);
          }, PROMOTION_CONTINUE_DELAY_MS);
          continuing.unref?.();
        },
      });
    },
    compactor: () => compactor,
    promote: () => promotion.promote(),
    promoteLocked: () => promotion.promoteLocked(),
    release(entityType) {
      // Only a partition with a pointer can be evicted (one that exists only in memory is left alone), so the
      // tracker's ids are exactly the evictable ones, with no `view()` (which builds every row and stub).
      const ids: string[] = [];
      for (const [id] of pointers.entries()) if (partitionTypeOf(id) === entityType) ids.push(id);
      host.memory.evictPartitions(ids);
    },
    hasPending: () => promotion.hasPending(),
    hasPendingRows: () => promotion.hasPendingRows(),
    observe: (delta) => promotion.observe(delta),
    observeLoaded: () => promotion.observeLoaded(),

    adopted(loaded) {
      const table = loaded.state?.table;
      // What the journal already declares decides which types this build actively partitions (before the state is configured).
      reselect(new Set((table?.view().partitionDeclarations ?? []).map((declaration) => declaration.entityType as string)));
      promotion?.observeLoaded(loaded.state ?? { typeRows: () => undefined, table: { stub: () => undefined } });
      pointers.seed(table && Object.fromEntries(table.allPartitionIds().flatMap((id) => {
        const pointer = table.pointer(id);
        return pointer ? [[id, pointer] as const] : [];
      })));
    },

    async ensureV4() {
      try {
        if ((await fs.stat(nodePath.join(directory, V4_JOURNAL_FILE))).size > 0) return;
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error; // ENOENT: no v4 yet
      }
      await migrateV3ToV4({ directory, partitions, lock: config.lock, openWaitMs: config.openWaitMs, onBackgroundError: config.onBackgroundError });
    },

    declare(delta, first) {
      if (!first || !config.declareAll) return delta;
      const have = new Set(
        [...(host.memory.view().partitionDeclarations ?? []), ...(delta.partitionDeclarations ?? [])].map((declaration) => declaration.entityType as string),
      );
      const missing = partitions.filter((partition) => !have.has(partition.index.entityType as string)).map(partitionDeclarationOf);
      if (missing.length === 0) return delta;
      return Object.assign(delta, { partitionDeclarations: [...(delta.partitionDeclarations ?? []), ...missing] });
    },

    async complete(delta) {
      const have = new Set((delta.stubs ?? []).map((stub) => `${stub.entityType}/${stub.id}`));
      const missing = (delta.records ?? []).filter((row) => byType.has(row.entityType) && !have.has(`${row.entityType}/${row.id}`));
      if (missing.length === 0) return delta;
      const stored = await lookup(missing); // a row whose home changed leaves its old partition
      const added: NonNullable<LocalFirstDelta["stubs"]> = [];
      const deletedStubs = [...(delta.deletedStubs ?? [])];
      const deletedRecords = [...(delta.deletedRecords ?? [])];
      for (const row of missing) {
        const stub = stubOf(byType.get(row.entityType)!, row);
        if (!stub) continue;
        added.push(stub);
        const prior = stored.get(`${row.entityType}/${row.id}`);
        if (prior?.home !== undefined && prior.home !== stub.home) {
          deletedStubs.push({ entityType: row.entityType, id: row.id, home: prior.home });
          deletedRecords.push({ entityType: row.entityType, id: row.id });
        }
      }
      return Object.assign(delta, {
        ...(added.length > 0 ? { stubs: [...(delta.stubs ?? []), ...added] } : {}),
        ...(deletedStubs.length > 0 ? { deletedStubs, deletedRecords } : {}),
      });
    },

    async versionsOf(rows) {
      return new Map([...(await lookup(rows))].map(([key, found]) => [key, found?.version]));
    },

    async prepareSnapshot(snapshot) {
      // A snapshot that already carries stubs or pointers is a v4 state (a cache, a prefix, this window's own): its
      // pointers can name generations a compaction since deleted, so they are rebuilt from the files
      // (`localFirstPartitionRebuild.ts`). Its `records` lack the partitioned rows the planner would look for.
      const v4 = !!(snapshot.stubs?.length || snapshot.partitionPointers);
      const source = v4 ? await reconcilePartitions(directory, partitions, snapshot, config.onBackgroundError) : snapshot;
      const stamped = withBacklogMigrated(source, new Date().toISOString(), !v4);
      const base = await partitionizeSnapshot(directory, partitions, stamped);
      await base.publish(); // under the lock (the caller's): a rebuild or import writes the main journal right after
      return base.main;
    },

    async planSnapshot() {
      const view = host.memory.view();
      if (eventBacklogMigrated(view)) return view;
      // Only an event that carries a payload copy can be a candidate; its row is looked up, never assumed absent.
      const refs = view.events
        .filter((event) => event.payload !== null && event.payload !== undefined && !isRecordPayloadMarker(event))
        .map((event) => ({ entityType: event.entityType as LocalEntityType, id: event.clientEntityId }));
      const records = await host.memory.read(async (tx) => {
        const rows: LocalRecord[] = [];
        for (const ref of refs) {
          const row = await tx.get(ref.entityType, ref.id);
          if (row) rows.push(row);
        }
        return rows;
      });
      return { ...view, records };
    },

    mergeV3: () => mergeV3Writes({
      directory,
      partitions,
      view: () => host.memory.view(),
      lookup,
      locked: host.underOpenLock,
      commit: (delta) => host.commitOpenDelta(delta),
      onBackgroundError: config.onBackgroundError,
    }),

    async retire() {
      await retireOldFormats(directory, config.onBackgroundError);
    },
  };
}
