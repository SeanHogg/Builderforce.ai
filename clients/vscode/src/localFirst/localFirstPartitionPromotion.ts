/**
 * Rows of a partitioned type that still sit in the MAIN journal move into their partitions (AE-G077).
 *
 * A type newly declared partitioned (usage, project-data-snapshot) arrives in a journal that holds its rows in
 * main frames. Opening that journal files each such row into a RESIDENT segment — in memory, with a stub and no
 * pointer, written nowhere — so until this runs the rows exist only in the main journal's old frames. Folding
 * main in that state would drop them (`view()` holds stubs, not partitioned rows). This module closes the gap:
 *
 *   1. PENDING = a stub of a declared type whose partition has no pointer;
 *   2. per batch of WHOLE partitions, ONE commit (`commitOpenDelta`, under the cross-window lock): each
 *      partition's frame is appended and fsynced FIRST, then the main frame — the commit point — names the stubs and
 *      pointers AND deletes the rows from main (`deletedRecords` with no `deletedStubs` names a main row);
 *   3. the batch's segments are evicted, so the heap holds stubs only; the caller then folds main
 *      (`compactNow`), which drops the old frames.
 *
 * Crash-safe: a crash after the partition frame and before the main frame leaves main exactly as it was (the rows
 * still in its frames, reads unchanged) and a partition file nothing names; the next run sets that file aside and
 * redoes the batch. A crash after the main frame has the rows only in partitions, the old main frames replayed
 * with their deletion. Idempotent: a promoted partition has a pointer, so it is never pending again. A batch is
 * whole partitions because a partition with a pointer is read from its file, never from main rows.
 */

import nodePath from "node:path";
import {
  partitionDeclarationOf,
  partitionIdOf,
  type AnyRecordPartition,
  type LocalEntityType,
  type LocalFirstDelta,
  type LocalFirstSnapshot,
  type LocalRecord,
  type MemoryLocalFirstStore,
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
export function batchesOf(pending: ReadonlyMap<string, readonly RecordStub[]>, limit: number): string[][] {
  const batches: string[][] = [];
  let current: string[] = [];
  let rows = 0;
  for (const [id, stubs] of pending) {
    current.push(id);
    rows += stubs.length;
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
   * Also persist the declaration of EVERY declared type, even one with no rows (the EXPAND/CONTRACT step,
   * `PARTITION_PROMOTION_ENABLED`). False: only rows that are pending are moved, and only their types declared.
   */
  declareAll: boolean;
}

export interface PartitionPromotion {
  /** Rows of a declared type wait in main, or (when `declareAll`) a declaration is not persisted yet. */
  hasPending(): boolean;
  /** Rows of a declared type wait in main: folding main now would drop them, so compaction must refuse. */
  hasPendingRows(): boolean;
  /** A delta this window applied but did not commit itself (another window's tail): rows of a declared type in it make main stale. */
  observe(delta: Pick<LocalFirstDelta, "reset" | "records">): void;
  /** A whole journal was adopted: check it again. */
  observeLoaded(): void;
  /** Under the open lock when something is pending. Returns the rows moved. */
  promote(): Promise<number>;
  /** The caller holds the lock and main is caught up (a commit's refresh, a reload). Returns the rows moved. */
  promoteLocked(): Promise<number>;
}

export function createPartitionPromotion(ports: PartitionPromotionPorts): PartitionPromotion {
  const declaredTypes = new Set(ports.partitions.map((partition) => partition.index.entityType as string));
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
      pending: pendingPartitions(view, declaredTypes),
      missing: ports.partitions.filter((partition) => !declared.has(partition.index.entityType as string)),
    };
  };
  const check = (): { rows: boolean; declarations: boolean } => {
    if (!unchecked) return { rows: false, declarations: false };
    const found = scan();
    const rows = found.pending.size > 0;
    const declarations = ports.declareAll && found.missing.length > 0;
    if (!rows && !declarations) unchecked = false;
    return { rows, declarations };
  };

  const commitBatch = async (ids: readonly string[], pending: ReadonlyMap<string, readonly RecordStub[]>, declared: Set<string>): Promise<number> => {
    const memory = ports.memory();
    const stubs = ids.flatMap((id) => pending.get(id) ?? []);
    // The rows are resident (they came out of main); a read of a partition with no pointer loads nothing.
    const rows = await memory.read(async (tx) => {
      const found: LocalRecord[] = [];
      for (const stub of stubs) {
        const row = await tx.get(stub.entityType, stub.id);
        if (row) found.push(row);
      }
      return found;
    });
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
    memory.evictPartitions(ids);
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

  const promoteLocked = async (): Promise<number> => {
    const { view, pending } = scan();
    const declared = new Set((view.partitionDeclarations ?? []).map((declaration) => declaration.entityType as string));
    let moved = 0;
    if (pending.size > 0) {
      await clearLeftovers(pending);
      for (const batch of batchesOf(pending, PROMOTION_BATCH_ROWS)) moved += await commitBatch(batch, pending, declared);
    }
    if (ports.declareAll) await declareMissing(declared);
    unchecked = false; // reached only when every commit above landed
    return moved;
  };

  return {
    hasPending: () => {
      const found = check();
      return found.rows || found.declarations;
    },
    hasPendingRows: () => check().rows,
    observe(delta) {
      if (delta.reset || (delta.records ?? []).some((row) => declaredTypes.has(row.entityType as string))) unchecked = true;
    },
    observeLoaded() {
      unchecked = true;
    },
    async promote() {
      if (!this.hasPending()) return 0; // the usual open never takes the lock for this
      return ports.underOpenLock(promoteLocked);
    },
    promoteLocked,
  };
}
