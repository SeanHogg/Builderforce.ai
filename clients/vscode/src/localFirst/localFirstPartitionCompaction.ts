/**
 * Partition compaction (AE-G031): a partition folds its own tail on its own policy, in two phases like
 * the main journal's (`localFirstCompaction.ts`, whose tail copy this reuses):
 *
 *   1. WITHOUT the lock: fold the partition file as it stood at its pointer and stream the rows into a
 *      temp named `*.tmp-<generation>`, fsynced.
 *   2. UNDER the lock (caught up with main): when the partition's pointer still names the same generation,
 *      copy the frames committed since onto the temp, fsync, rename it to the new generation's name, and
 *      commit a main frame that switches the pointer. Anything else discards the temp.
 *
 * Old generations are deleted afterwards, under the lock, only when no pointer names them
 * (`removeUnreferencedPartitions`); a reader still on one gets ENOENT and retries
 * (`localFirstPartitionLoader.ts`).
 *
 * A fold that forgets rows (retention) is only valid for the frames it judged: when another window's frame lands in
 * the partition between the fold and the lock, the pass is BUSY — the temp is discarded and the fold is judged again
 * from the new end, up to `MAX_FOLD_ATTEMPTS` times. A partition still busy after that is DEFERRED: `due()` keeps naming it,
 * and the next idle compaction pass folds it PLAIN (it forgets nothing, so a landing frame is only carried over) — a
 * partition that is written to whenever a fold is tried must still fold eventually; retention catches up on a quiet pass.
 */

import nodeFs from "node:fs";
import nodePath from "node:path";
import {
  applyJournalRetention,
  mintJournalGeneration,
  partitionTypeOf,
  shouldCompactJournal,
  snapshotFrames,
  type JournalCompactionPolicy,
  type LocalEntityType,
  type LocalFirstDelta,
  type RetentionRule,
} from "@builderforce/local-first";
import { renameDurably, writeFrameFile } from "./localFirstAtomicFile";
import { copyCommittedTail } from "./localFirstCompaction";
import { yieldToEventLoop } from "./localFirstEventLoop";
import { foldPartitionFile, PartitionDamagedError, PartitionMissingError, removeUnreferencedPartitions } from "./localFirstPartitionFiles";
import { partitionFileName, partitionRelativePath, partitionTempName, type VsixPartitionPointer } from "./localFirstPartitionNames";
import type { PointerTracker } from "./localFirstPartitionCommit";

const fs = nodeFs.promises;

/** A partition's tail is measured like the main journal's, against thresholds sized for one chat. */
export const DEFAULT_PARTITION_COMPACTION: JournalCompactionPolicy = Object.freeze({ maxFrames: 2048, maxBytes: 32 * 1024 * 1024 });

/** Folds one pass makes of a partition that keeps receiving frames while retention judges it. */
export const MAX_FOLD_ATTEMPTS = 3;

/** The home a partition id names (`<entityType>\0<home>`): what a row deleted from that partition lived under. */
export const homeOfPartitionId = (partitionId: string): string => partitionId.slice(partitionId.indexOf("\u0000") + 1);

export interface PartitionCompactionPorts {
  directory: string;
  pointers: PointerTracker;
  policy?: Partial<JournalCompactionPolicy>;
  /** What a fold forgets — the SAME table as the main journal's fold (`localFirstRetentionRules.ts`). */
  retention?: readonly RetentionRule[];
  now?: () => Date;
  /** Run `work` as the lock holder, with memory caught up with the main journal. */
  exclusive<T>(work: () => Promise<T>): Promise<T>;
  /** Append one main frame and apply it (under the lock). */
  commitMain(delta: LocalFirstDelta): Promise<void>;
  onDamaged(partitionId: string, pointer: VsixPartitionPointer, reason: string): void;
  onBackgroundError(error: unknown): void;
}

export interface PartitionCompactor {
  /**
   * The partitions whose tail is past the policy, and those a busy pass deferred. `among`: judge only these (the ones a
   * commit just moved), so the per-commit check costs the commit's partitions, never every partition of the store.
   */
  due(among?: Iterable<string>): string[];
  /** Compact one. Returns whether a new generation was published. */
  compact(partitionId: string): Promise<boolean>;
}

/** `busy`: a frame landed while retention was judging, so the pass was discarded and may be tried again. */
type FoldOutcome = "published" | "skipped" | "busy";

export function createPartitionCompactor(ports: PartitionCompactionPorts): PartitionCompactor {
  const policy = { ...DEFAULT_PARTITION_COMPACTION, ...ports.policy };
  const tailOf = (pointer: VsixPartitionPointer): { frames: number; bytes: number } =>
    ({ frames: pointer.tailFrames, bytes: pointer.length - pointer.base });
  const nowOf = ports.now ?? ((): Date => new Date());
  /** Partitions every attempt of a pass found busy: folded at the next idle pass whatever their tail measures. */
  const deferred = new Set<string>();

  /**
   * What the retention table forgets of a folded partition. The deletion of each row names the home of the partition it
   * is IN (its `partitionId`), never one derived from the row again: the rows of a partition file all live under it.
   */
  const retainedRows = (partitionId: string, folded: Awaited<ReturnType<typeof foldPartitionFile>>) => {
    if (!folded || !ports.retention?.length) return undefined;
    const result = applyJournalRetention(folded, ports.retention, nowOf());
    if (result.dropped.length === 0) return undefined;
    const home = homeOfPartitionId(partitionId);
    const deletions: Array<{ entityType: LocalEntityType; id: string; home: string }> =
      result.dropped.map((gone) => ({ entityType: gone.entityType, id: gone.id, home }));
    return { snapshot: result.snapshot, deletions };
  };

  /**
   * One fold of one partition. `force`: a retry of a busy or deferred pass, which folds whatever the tail measures.
   * `retain` false: the fold forgets NOTHING, so a frame that lands meanwhile is simply carried over by the tail copy.
   */
  const foldOnce = async (partitionId: string, { force, retain }: { force: boolean; retain: boolean }): Promise<FoldOutcome> => {
    const adoption = ports.pointers.adoption();
    const before = ports.pointers.get(partitionId);
    if (!before || (!force && !shouldCompactJournal(tailOf(before), policy))) return "skipped";
    let folded: Awaited<ReturnType<typeof foldPartitionFile>>;
    try {
      folded = await foldPartitionFile(nodePath.join(ports.directory, before.file), before.length);
    } catch (error) {
      if (error instanceof PartitionDamagedError) ports.onDamaged(partitionId, before, error.message);
      else if (error instanceof PartitionMissingError) {
        // Gone: another window compacted it (the next read follows the new pointer, and the loader tells loss
        // from that). A lock that has not passed is reported; this pass is skipped either way.
        if (!error.gone) ports.onBackgroundError(error);
      } else throw error;
      return "skipped";
    }
    // The SAME retention table as the main fold (`applyJournalRetention`): rows it forgets are left out of the new generation.
    const retained = retain ? retainedRows(partitionId, folded) : undefined;
    if (retained) folded = retained.snapshot;
    const generation = mintJournalGeneration();
    const finalName = partitionFileName(partitionTypeOf(partitionId), homeOfPartitionId(partitionId), generation);
    const finalPath = nodePath.join(ports.directory, partitionRelativePath(finalName));
    const temporary = nodePath.join(ports.directory, partitionRelativePath(partitionTempName(finalName, generation)));
    const written = await writeFrameFile(temporary, snapshotFrames(folded ?? emptySnapshot(), yieldToEventLoop, undefined, generation));
    try {
      return await ports.exclusive<FoldOutcome>(async () => {
        const now = ports.pointers.get(partitionId);
        if (ports.pointers.adoption() !== adoption || !now || now.file !== before.file || now.generation !== before.generation || now.length < before.length) {
          await fs.rm(temporary, { force: true });
          return "skipped";
        }
        if (retained && retained.deletions.length > 0) {
          // A frame landed since the fold: it may have updated a row the temp leaves out. Keep everything this pass.
          if (now.length !== before.length) {
            await fs.rm(temporary, { force: true });
            return "busy";
          }
          // The deletion goes through the ordinary route (a partition deletion frame + the stub's removal in main),
          // so the pointer and the stubs stay one consistent state; the tail copy below carries that frame over.
          await ports.commitMain({ deletedRecords: retained.deletions.map(({ entityType, id }) => ({ entityType, id })), deletedStubs: [...retained.deletions] });
        }
        const current = ports.pointers.get(partitionId) ?? now;
        const handle = await fs.open(temporary, "r+");
        let copied: { frames: number; bytes: number };
        try {
          copied = await copyCommittedTail(nodePath.join(ports.directory, current.file), before.length, current.length, handle, written.bytes);
          await handle.sync();
        } finally {
          await handle.close();
        }
        await renameDurably(temporary, finalPath);
        const next: VsixPartitionPointer = {
          file: partitionRelativePath(finalName),
          length: written.bytes + copied.bytes,
          generation,
          commitSeq: current.commitSeq,
          base: written.bytes,
          tailFrames: copied.frames,
        };
        await ports.commitMain({ partitionPointers: { [partitionId]: next } });
        await removeUnreferencedPartitions(ports.directory, ports.pointers.files(), ports.onBackgroundError);
        return "published";
      });
    } catch (error) {
      await fs.rm(temporary, { force: true }).catch(() => undefined);
      throw error;
    }
  };

  return {
    due(among) {
      const ids = new Set<string>(deferred);
      if (among) {
        for (const id of among) {
          const pointer = ports.pointers.get(id);
          if (pointer && shouldCompactJournal(tailOf(pointer), policy)) ids.add(id);
        }
      } else {
        for (const [id, pointer] of ports.pointers.entries()) if (shouldCompactJournal(tailOf(pointer), policy)) ids.add(id);
      }
      for (const id of ids) if (!ports.pointers.get(id)) ids.delete(id); // a deferred partition that is gone needs no fold
      return [...ids];
    },

    async compact(partitionId) {
      if (deferred.has(partitionId)) {
        // The idle pass: a plain fold (nothing is forgotten, so no landing frame can make it busy). What retention would
        // forget goes in the next ordinary pass, once the partition is quiet.
        deferred.delete(partitionId);
        return (await foldOnce(partitionId, { force: true, retain: false })) === "published";
      }
      for (let attempt = 1; attempt <= MAX_FOLD_ATTEMPTS; attempt += 1) {
        const outcome = await foldOnce(partitionId, { force: attempt > 1, retain: true });
        if (outcome !== "busy") return outcome === "published";
      }
      deferred.add(partitionId); // busy on every attempt: the next idle pass folds it
      return false;
    },
  };
}

const emptySnapshot = () => ({ records: [], events: [], mappings: [], receipts: [], conflicts: [], cursors: {}, nextSequence: 1 });
