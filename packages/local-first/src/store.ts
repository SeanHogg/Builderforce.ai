/**
 * The in-memory local-first store and the public store surface.
 *
 * The contract lives in `storeContract.ts`, the committed state in `storeState.ts`, the
 * copy-on-write transaction in `storeTransaction.ts`, and what a commit changed in
 * `localFirstDelta.ts`; this module composes them and re-exports the lot, so
 * `import … from './store.js'` stays the one path.
 *
 * A commit costs O(rows it changed): the transaction writes a draft overlay, the store
 * hands the resulting delta to the host's `onCommit` (the journal append), and only once
 * that resolves is the delta applied to the long-lived committed state. A host that
 * learns of another window's commit calls `applyDelta` instead of rebuilding.
 */

import {
  UNBOUND_DESTINATION,
  type EntityDestination,
  type LocalEntityType,
  type LocalRecord,
} from './records.js';
import { isEmptyDelta, type LocalFirstChange, type LocalFirstDelta } from './localFirstDelta.js';
import { CommittedState } from './storeState.js';
import { Transaction } from './storeTransaction.js';
import type {
  LocalFirstListener,
  LocalFirstSnapshot,
  LocalFirstStore,
  LocalFirstTransaction,
} from './storeContract.js';
import { clone } from './clone.js';
import { indexKeyOf, type RecordIndex, type RecordIndexKey } from './recordIndex.js';
import type { ScanVisit } from './storeContract.js';
import type { AnyRecordPartition, PartitionLoader } from './recordPartition.js';

export * from './storeContract.js';
export { defineRecordIndex, type RecordIndex, type RecordIndexKey } from './recordIndex.js';
export { changeTouches, isEmptyDelta, resetDeltaOf, type LocalFirstChange, type LocalFirstDelta } from './localFirstDelta.js';
export {
  defineRecordPartition,
  homeOfRow,
  partitionDeclarationOf,
  partitionIdOf,
  partitionTypeOf,
  stubOf,
  type AnyRecordPartition,
  type PartitionDeclaration,
  type PartitionLoader,
  type PartitionPointer,
  type RecordPartition,
  type RecordStub,
} from './recordPartition.js';
export { splitPartitionedDelta } from './partitionedDelta.js';

/**
 * Rows of `type` for which `where` holds, cloned — and ONLY those. `list` clones every
 * row of the type before the caller filters; this scans without cloning and clones the
 * matches, so reading one chat out of a whole history costs that chat.
 */
export async function selectRecords<T = unknown>(
  tx: LocalFirstTransaction,
  type: LocalEntityType | undefined,
  where?: (row: Readonly<LocalRecord<T>>) => boolean,
): Promise<LocalRecord<T>[]> {
  const matches: LocalRecord<T>[] = [];
  await tx.scan<T>(type, (row) => {
    if (!where || where(row)) matches.push(row as LocalRecord<T>);
  });
  return clone(matches);
}

/**
 * Visit one group of a secondary index WITHOUT cloning (`LocalFirstTransaction.scanIndex`):
 * the group's live rows only, handed over as the store's own committed rows — never mutate
 * or retain one (`selectByIndex` clones). Order is UNSPECIFIED: sort if it matters. A
 * transaction without `scanIndex` (a hand-rolled fake) is read by a filtered `scan` — the
 * same rows, not indexed.
 */
export async function scanByIndex<T = unknown>(
  tx: LocalFirstTransaction,
  index: RecordIndex<T>,
  key: RecordIndexKey,
  visit: ScanVisit<T>,
): Promise<void> {
  if (tx.scanIndex) return tx.scanIndex(index, key, visit);
  return tx.scan<T>(index.entityType, (row) => (indexKeyOf(index as RecordIndex, row as LocalRecord) === key ? visit(row) : undefined));
}

/** `scanByIndex`, cloned — the group's rows for which `where` holds, and only those. */
export async function selectByIndex<T = unknown>(
  tx: LocalFirstTransaction,
  index: RecordIndex<T>,
  key: RecordIndexKey,
  where?: (row: Readonly<LocalRecord<T>>) => boolean,
): Promise<LocalRecord<T>[]> {
  const matches: LocalRecord<T>[] = [];
  await scanByIndex<T>(tx, index, key, (row) => {
    if (!where || where(row)) matches.push(row as LocalRecord<T>);
  });
  return clone(matches);
}

export interface MemoryLocalFirstStoreOptions {
  /**
   * Called with the commit's delta BEFORE it is published. A host appends it to its
   * journal here; if it throws, nothing is published and the transaction fails, so a read
   * can never observe a commit no restart would see. Not called for a transaction that
   * wrote nothing. The delta's rows are the store's own — read them, never mutate them.
   */
  onCommit?: (delta: LocalFirstDelta) => Promise<void>;
  /**
   * The record types stored in partitions (`defineRecordPartition`). Their rows live in
   * per-partition segments, never in the main state; what is always in memory is a stub per row.
   * Without a `loader` every partition is resident, so a store with partitions behaves the same
   * as one without — the rows are just filed by home.
   *
   * `onCommit` receives the commit with the partitioned rows still in `records` and
   * `deletedRecords`, plus the `stubs` / `deletedStubs` that name them: `splitPartitionedDelta`
   * separates them. A host that stores partitions apart sets `partitionPointers` on the delta
   * there (the one field it owns) — the state moves its pointers with the commit.
   */
  partitions?: readonly AnyRecordPartition[];
  /** Reads a partition that is in storage but not in memory. With none, every partition is resident. */
  loader?: PartitionLoader;
}

export interface MemoryLocalFirstStore extends LocalFirstStore {
  /**
   * Apply a commit made elsewhere (another window's journal frame, or a full reload as a
   * `reset` delta). Listeners are told the change, or `undefined` for a reset. Throws if a
   * transaction is in flight: the host applies foreign commits only between its own.
   */
  applyDelta(delta: LocalFirstDelta): void;
  /** Install a replayed state before the store is first published to readers. */
  adoptInitialState(state: CommittedState): void;
  /**
   * The committed state as arrays WITHOUT cloning the rows: read-only, valid until the next
   * commit. A compaction streams it to disk; `export()` is the cloning, caller-owned form.
   * With partitions it holds the unpartitioned rows plus stubs, pointers and declarations, and
   * never loads a partition.
   */
  view(): LocalFirstSnapshot;
  /** The three sync-status tables, with no traversal of unrelated records or partitions. */
  syncFacts(): Pick<LocalFirstSnapshot, 'events' | 'receipts' | 'conflicts'>;
  /** Bring these partitions current (`partitionIdOf`). A load commits nothing and notifies nobody. */
  ensureLoaded(partitionIds: Iterable<string>): Promise<void>;
  /**
   * Drop these partitions' loaded segments, so the next read of each loads it whole. A recovery
   * calls it when a read left a partition in doubt. Partitions that exist only in memory (no
   * pointer yet) and every partition of a store with no loader are left alone: nothing could
   * read them back. A read that FAILED needs no eviction: the loader rejected, so nothing was installed.
   */
  evictPartitions(partitionIds: Iterable<string>): void;
}

export function createMemoryLocalFirstStore(
  initial?: Partial<LocalFirstSnapshot>,
  options: MemoryLocalFirstStoreOptions = {},
): MemoryLocalFirstStore {
  let state = CommittedState.from(initial);
  const partitions = options.partitions ?? [];
  state.configurePartitions(partitions, options.loader);
  let tail: Promise<unknown> = Promise.resolve();
  let transacting = false;
  const listeners = new Set<LocalFirstListener>();
  const notify = (change: LocalFirstChange | undefined): void => {
    for (const listener of [...listeners]) listener(change);
  };
  return {
    // Reads see the committed Maps directly: a transaction is an overlay, so there is no
    // per-read index to build and no whole-store clone — only the rows a caller asks for
    // are cloned.
    read: (work) => work(new Transaction(state, false)),
    transact(work) {
      const run = tail.then(async () => {
        const draft = new Transaction(state, true);
        transacting = true;
        try {
          const result = await work(draft);
          const delta = draft.delta();
          if (!isEmptyDelta(delta)) await options.onCommit?.(delta);
          const change = state.applyDelta(delta);
          transacting = false;
          notify(change);
          return result;
        } finally {
          transacting = false;
        }
      });
      tail = run.catch(() => undefined);
      return run;
    },
    applyDelta(delta) {
      if (transacting) throw new Error('local_first_apply_during_transaction');
      notify(state.applyDelta(delta));
    },
    adoptInitialState(replayed) {
      // A journal fold builds its state with no knowledge of this store's partitions.
      replayed.configurePartitions(partitions, options.loader);
      state = replayed;
    },
    view: () => state.view(),
    syncFacts: () => state.syncFacts(),
    // The whole store, every partition loaded: a caller of `export` gets every row, as always.
    export: async () => clone(await state.fullView()),
    ensureLoaded: (partitionIds) => state.ensureLoaded(partitionIds),
    evictPartitions: (partitionIds) => state.table.evict(partitionIds),
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}

export function newLocalRecord<T>(input: {
  id: string;
  entityType: LocalEntityType;
  payload: T;
  deviceId: string;
  destination?: EntityDestination;
  occurredAt?: string;
  schemaVersion?: number;
}): LocalRecord<T> {
  const at = input.occurredAt ?? new Date().toISOString();
  return {
    id: input.id,
    entityType: input.entityType,
    schemaVersion: input.schemaVersion ?? 1,
    version: 1,
    destination: input.destination ?? UNBOUND_DESTINATION,
    occurredAt: at,
    updatedAt: at,
    payload: input.payload,
    provenance: { deviceId: input.deviceId, source: 'local' },
  };
}
