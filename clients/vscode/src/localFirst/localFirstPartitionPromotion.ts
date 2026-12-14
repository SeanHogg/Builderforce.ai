/**
 * Rows of a partitioned type that still sit in the MAIN journal move into their partitions (AE-G077).
 *
 * A type newly declared partitioned (usage, project-data-snapshot) arrives in a journal that holds its rows in
 * main frames. Opening that journal files each such row into a RESIDENT segment — in memory, with a stub and no
 * pointer, written nowhere — so until this runs the rows exist only in the main journal's old frames. Folding
 * main in that state would drop them (`view()` holds stubs, not partitioned rows). This module closes the gap:
 *
 *   1. PENDING = every row of a declared type the MAIN journal holds (`held`, learnt from an adopted journal and from
 *      tailed deltas) whatever its partition's pointer state — a partition can have a pointer AND raw rows in main (an
 *      older window appended one) and folding main would drop them — plus a stub of a declared type with no pointer;
 *   2. per batch of WHOLE partitions, ONE commit (`commitOpenDelta`, under the cross-window lock): each
 *      partition's frame is appended and fsynced FIRST, then the main frame — the commit point — names the stubs and
 *      pointers AND deletes the rows from main (`deletedRecords` with no `deletedStubs` names a main row);
 *   3. the batch's segments are evicted, so the heap holds stubs only; the caller then folds main
 *      (`compactNow`), which drops the old frames.
 *
 * Crash-safe: a crash after the partition frame and before the main frame leaves main exactly as it was (the rows
 * still in its frames, reads unchanged) and a partition file nothing names; the next run sets that file aside and
 * redoes the batch. A crash after the main frame has the rows only in partitions, the old main frames replayed
 * with their deletion. A row moved into a partition that already has a pointer is APPENDED to it. A batch is
 * whole partitions because a partition with a pointer is read from its file, never from main rows.
 */

import nodePath from "node:path";
import {
  partitionDeclarationOf,
  partitionIdOf,
  stubOf,
  type AnyRecordPartition,
  type LocalEntityType,
  type LocalFirstDelta,
  type LocalFirstSnapshot,
  type LocalRecord,
  type MemoryLocalFirstStore,
  type RecordPartition,
  type RecordStub,
} from "@builderforce/local-first";
import { pruneSetAsidePartitions, setAsideUnreferencedPartitions } from "./localFirstPartitionFiles";
import type { PointerTracker } from "./localFirstPartitionCommit";
import { parsePartitionFileName } from "./localFirstPartitionNames";

/** Rows per commit (a batch always ends on a whole partition, so one big partition is one commit). */
export const PROMOTION_BATCH_ROWS = 2000;

/** The stubs of the declared types whose partition has no pointer yet, grouped by partition id. */
export function pendingPartitions(
  view: Pick<LocalFirstSnapshot, "stubs" | "partitionPointers">,
  declaredTypes: ReadonlySet<string>,
): Map<string, RecordStub[]> {
  const pending = new Map<string, RecordStub[]>();
  const pointers = view.partitionPointers ?? {};
  for (const stub of view.stubs ?? []) {
    if (!declaredTypes.has(stub.entityType)) continue;
    const id = partitionIdOf(stub.entityType, stub.home);
    if (id in pointers) continue;
    const group = pending.get(id);
    if (group) group.push(stub);
    else pending.set(id, [stub]);
  }
  return pending;
}

/** The partition ids in `pending` cut into batches of at least `limit` rows (the last may be smaller). */
export function batchesOf(pending: ReadonlyMap<string, readonly unknown[]>, limit: number): string[][] {
  const batches: string[][] = [];
  let current: string[] = [];
  let rows = 0;
  for (const [id, group] of pending) {
    current.push(id);
    rows += group.length;
    if (rows >= limit) {
      batches.push(current);
      current = [];
      rows = 0;
    }
  }
  if (current.length > 0) batches.push(current);
  return batches;
}

export interface PartitionPromotionPorts {
  directory: string;
  partitions: readonly AnyRecordPartition[];
  pointers: PointerTracker;
  memory(): MemoryLocalFirstStore;
  /** Under the cross-window lock with main caught up: one main frame appended (partitions first) and applied. */
  commitOpenDelta(delta: LocalFirstDelta): Promise<void>;
  /** Hold the lock, caught up with the journal. */
  underOpenLock<T>(work: () => Promise<T>): Promise<T>;
  report(error: unknown): void;
  /**
   * Also persist the declaration of EVERY declared type, even one with no rows (on since the 2026-12-13 CONTRACT,
   * `PARTITION_PROMOTION_ENABLED`). False: only rows that are pending are moved, and only their types declared.
   */
  declareAll: boolean;
  /**
   * Whether the main journal holds a frame yet. Declarations are LAZY on a journal with none: a store that never committed
   * writes no file, and its first commit carries every declaration in its own frame (`PartitionedStorage.declare`). Default: true.
   */
  journalStarted?(): boolean;
  /** `promoteLocked` moved one batch and more wait: run the next one in a LATER commit, after the lock has been released. */
  continueLater?(): void;
}

/** What an adopted journal's replayed state offers: its main rows by type, and the stubs. */
export interface LoadedMainRows {
  typeRows(entityType: LocalEntityType): ReadonlyMap<string, LocalRecord> | undefined;
  table: { stub(entityType: LocalEntityType, id: string): RecordStub | undefined };
}

export interface PartitionPromotion {
  /** Rows of a declared type wait in main, or (when `declareAll`) a declaration is not persisted yet. */
  hasPending(): boolean;
  /** Rows of a declared type wait in main: folding main now would drop them, so compaction must refuse. */
  hasPendingRows(): boolean;
  /** A delta this window applied but did not commit itself (another window's tail): rows of a declared type in it make main stale. */
  observe(delta: Pick<LocalFirstDelta, "reset" | "records" | "stubs" | "deletedRecords">): void;
  /** A whole journal was adopted: check it again, and learn which rows of a declared type its main state holds. */
  observeLoaded(loaded?: LoadedMainRows): void;
  /** This window committed `delta` (a row written to its partition supersedes the main copy it held). */
  settle(delta: Pick<LocalFirstDelta, "records" | "stubs" | "deletedRecords">): void;
  /** Under the open lock when something is pending. Returns the rows moved. */
  promote(): Promise<number>;
  /** The caller holds the lock and main is caught up (a commit's refresh, a reload). Returns the rows moved. */
  promoteLocked(): Promise<number>;
}

export function createPartitionPromotion(ports: PartitionPromotionPorts): PartitionPromotion {
  /** `ports.partitions` is live: a journal that declares a type makes it active (`localFirstPartitionedStorage.ts`). */
  const declaredTypes = (): Set<string> => new Set(ports.partitions.map((partition) => partition.index.entityType as string));
  const keyOf = (row: { entityType: string; id: string }): string => `${row.entityType}/${row.id}`;
  /** Every row of a declared type the MAIN journal holds (no stub names it as moved), whatever its partition's pointer. */
  const held = new Map<string, LocalRecord>();
  const homeOf = (row: LocalRecord): string | number | undefined => {
    const partition = ports.partitions.find((candidate) => candidate.index.entityType === row.entityType);
    return partition ? stubOf(partition as RecordPartition, row)?.home : undefined;
  };
  /**
   * `view()` builds every row and stub, so the check is NOT run per commit unless something could have changed it:
   * the open, an adopted journal, or a foreign delta that carries a row of a declared type (an older build's write).
   * A clean check clears it.
   */
  let unchecked = true;
  const scan = (): { view: LocalFirstSnapshot; pending: Map<string, RecordStub[]>; missing: AnyRecordPartition[] } => {
    const view = ports.memory().view();
    const declared = new Set((view.partitionDeclarations ?? []).map((declaration) => declaration.entityType as string));
    return {
      view,
      pending: pendingPartitions(view, declaredTypes()),
      missing: ports.partitions.filter((partition) => !declared.has(partition.index.entityType as string)),
    };
  };
  /** An open persists declarations only where a journal exists to hold them; a fresh store declares in its first commit. */
  const declaring = (): boolean => ports.declareAll && (ports.journalStarted?.() ?? true);
  const check = (): { rows: boolean; declarations: boolean } => {
    const heldRows = held.size > 0;
    if (!unchecked) return { rows: heldRows, declarations: false };
    const found = scan();
    const rows = heldRows || found.pending.size > 0;
    const declarations = declaring() && found.missing.length > 0;
    if (!rows && !declarations) unchecked = false;
    return { rows, declarations };
  };

  /** The rows to move, by partition: the resident rows of a stub with no pointer, and every held main row. */
  const rowsToMove = async (pending: ReadonlyMap<string, readonly RecordStub[]>): Promise<Map<string, LocalRecord[]>> => {
    const memory = ports.memory();
    const byKey = new Map<string, LocalRecord>();
    // The resident rows came out of main; a read of a partition with no pointer loads nothing.
    await memory.read(async (tx) => {
      for (const stubs of pending.values()) {
        for (const stub of stubs) {
          const row = await tx.get(stub.entityType, stub.id);
          if (row) byKey.set(keyOf(row), row);
        }
      }
      for (const [key, row] of held) {
        if (byKey.has(key)) continue;
        // A row this window already wrote a newer version of to its partition is superseded, not moved.
        const stub = await tx.stub?.(row.entityType, row.id);
        if (stub && stub.version > row.version) held.delete(key);
        else byKey.set(key, row);
      }
    });
    const groups = new Map<string, LocalRecord[]>();
    for (const row of byKey.values()) {
      const home = homeOf(row);
      if (home === undefined) { held.delete(keyOf(row)); continue; }
      const id = partitionIdOf(row.entityType, home);
      const group = groups.get(id);
      if (group) group.push(row);
      else groups.set(id, [row]);
    }
    return groups;
  };

  const commitBatch = async (ids: readonly string[], groups: ReadonlyMap<string, readonly LocalRecord[]>, declared: Set<string>): Promise<number> => {
    const rows = ids.flatMap((id) => groups.get(id) ?? []);
    if (rows.length === 0) return 0;
    const declarations = ports.partitions
      .filter((partition) => rows.some((row) => row.entityType === partition.index.entityType) && !declared.has(partition.index.entityType))
      .map(partitionDeclarationOf);
    const delta: LocalFirstDelta = {
      records: rows,
      // No `deletedStubs`: the deletion names the row's copy in the MAIN state, which replays the old frames.
      deletedRecords: rows.map((row) => ({ entityType: row.entityType, id: row.id })),
      ...(declarations.length > 0 ? { partitionDeclarations: declarations } : {}),
    };
    await ports.commitOpenDelta(delta);
    for (const declaration of declarations) declared.add(declaration.entityType);
    for (const row of rows) held.delete(keyOf(row));
    ports.memory().evictPartitions(ids);
    return rows.length;
  };

  /** One commit naming every declared type the journal does not hold a declaration for (a type with no rows has no batch). */
  const declareMissing = async (declared: Set<string>): Promise<void> => {
    const missing = ports.partitions.filter((partition) => !declared.has(partition.index.entityType as string));
    if (missing.length === 0) return;
    const declarations = missing.map(partitionDeclarationOf);
    await ports.commitOpenDelta({ partitionDeclarations: declarations });
    for (const declaration of declarations) declared.add(declaration.entityType as string);
  };

  /** Set aside the partition files an interrupted move left for exactly these pending partitions; prune old set-asides. */
  const clearLeftovers = async (pending: ReadonlyMap<string, readonly RecordStub[]>): Promise<void> => {
    const aside = await setAsideUnreferencedPartitions(ports.directory, ports.pointers.files(), (file) => {
      const parsed = parsePartitionFileName(nodePath.basename(file));
      return !!parsed && pending.has(partitionIdOf(parsed.entityType as LocalEntityType, parsed.home));
    });
    if (aside.length > 0) ports.report(new Error(`local-first: ${aside.length} partition files an interrupted move left were set aside: ${aside.join(", ")}`));
    await pruneSetAsidePartitions(ports.directory, ports.report);
  };

  /**
   * ONE batch (whole partitions, about `PROMOTION_BATCH_ROWS` rows) under a held lock, then every missing declaration.
   * Each batch is a crash-safe commit and the move is resumable, so a caller releases the lock BETWEEN batches (a 40k-row
   * move with an fsync per partition would otherwise hold it past another window's commit timeout). `more`: batches wait.
   */
  const promoteBatch = async (): Promise<{ moved: number; more: boolean }> => {
    const { view, pending } = scan();
    const declared = new Set((view.partitionDeclarations ?? []).map((declaration) => declaration.entityType as string));
    let moved = 0;
    const groups = await rowsToMove(pending);
    const batches = batchesOf(groups, PROMOTION_BATCH_ROWS);
    if (batches.length > 0) {
      await clearLeftovers(pending);
      moved = await commitBatch(batches[0]!, groups, declared);
    }
    if (declaring()) await declareMissing(declared);
    const more = batches.length > 1;
    if (!more) unchecked = false; // reached only when every commit above landed and nothing waits
    return { moved, more };
  };

  /** Under a commit's lock: at most ONE batch; the rest follows through `continueLater` (another commit's refresh). */
  const promoteLocked = async (): Promise<number> => {
    const { moved, more } = await promoteBatch();
    if (more) ports.continueLater?.();
    // The caller folds main after a move (`compactNow`), which refuses while rows wait: report 0 until the LAST batch.
    return more ? 0 : moved;
  };

  return {
    hasPending: () => {
      const found = check();
      return found.rows || found.declarations;
    },
    hasPendingRows: () => check().rows,
    observe(delta) {
      if (delta.reset) held.clear();
      for (const gone of delta.deletedRecords ?? []) held.delete(keyOf(gone));
      const stubbed = new Set((delta.stubs ?? []).map(keyOf));
      for (const row of delta.records ?? []) {
        if (!stubbed.has(keyOf(row)) && homeOf(row) !== undefined) held.set(keyOf(row), row);
      }
      if (delta.reset || (delta.records ?? []).some((row) => declaredTypes().has(row.entityType as string))) unchecked = true;
    },
    observeLoaded(loaded) {
      unchecked = true;
      if (!loaded) return; // nothing learnt about main's rows: keep what is held
      held.clear();
      for (const type of declaredTypes()) {
        for (const row of loaded?.typeRows(type as LocalEntityType)?.values() ?? []) {
          if (homeOf(row) === undefined) continue;
          const stub = loaded?.table.stub(row.entityType, row.id);
          if (!stub || stub.version <= row.version) held.set(keyOf(row), row);
        }
      }
    },
    settle(delta) {
      const stubbed = new Set((delta.stubs ?? []).map(keyOf));
      for (const row of delta.records ?? []) if (stubbed.has(keyOf(row))) held.delete(keyOf(row));
      for (const gone of delta.deletedRecords ?? []) held.delete(keyOf(gone));
    },
    async promote() {
      if (!this.hasPending()) return 0; // the usual open never takes the lock for this
      let total = 0;
      for (;;) {
        // The lock is taken, and main caught up, ONCE PER BATCH: other windows commit between batches.
        const { moved, more } = await ports.underOpenLock(promoteBatch);
        total += moved;
        if (!more || moved === 0) return total;
      }
    },
    promoteLocked,
  };
}
