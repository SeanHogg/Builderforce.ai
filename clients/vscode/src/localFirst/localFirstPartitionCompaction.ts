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
 */

import nodeFs from "node:fs";
import nodePath from "node:path";
import {
  applyJournalRetention,
  mintJournalGeneration,
  partitionTypeOf,
  recordKey,
  shouldCompactJournal,
  snapshotFrames,
  stubOf,
  type AnyRecordPartition,
  type JournalCompactionPolicy,
  type LocalEntityType,
  type LocalFirstDelta,
  type RecordIndexKey,
  type RecordPartition,
  type RetentionRule,
} from "@builderforce/local-first";
import { renameDurably, writeFrameFile } from "./localFirstAtomicFile";
import { copyCommittedTail } from "./localFirstCompaction";
import { yieldToEventLoop } from "./localFirstJournalIo";
import { foldPartitionFile, PartitionDamagedError, PartitionMissingError, removeUnreferencedPartitions } from "./localFirstPartitionFiles";
import { partitionFileName, partitionRelativePath, partitionTempName, type VsixPartitionPointer } from "./localFirstPartitionNames";
import type { PointerTracker } from "./localFirstPartitionCommit";

const fs = nodeFs.promises;

/** A partition's tail is measured like the main journal's, against thresholds sized for one chat. */
export const DEFAULT_PARTITION_COMPACTION: JournalCompactionPolicy = Object.freeze({ maxFrames: 2048, maxBytes: 32 * 1024 * 1024 });

export interface PartitionCompactionPorts {
  directory: string;
  pointers: PointerTracker;
  policy?: Partial<JournalCompactionPolicy>;
  /** The ACTIVE partitions (live): a forgotten row's stub home is derived through its partition. */
  partitions?: readonly AnyRecordPartition[];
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
  /** The partitions whose tail is past the policy. */
  due(): string[];
  /** Compact one. Returns whether a new generation was published. */
  compact(partitionId: string): Promise<boolean>;
}

export function createPartitionCompactor(ports: PartitionCompactionPorts): PartitionCompactor {
  const policy = { ...DEFAULT_PARTITION_COMPACTION, ...ports.policy };
  const tailOf = (pointer: VsixPartitionPointer): { frames: number; bytes: number } =>
    ({ frames: pointer.tailFrames, bytes: pointer.length - pointer.base });

  const nowOf = ports.now ?? ((): Date => new Date());

  /**
   * What the retention table forgets of a folded partition, with the stub each row leaves in main (`undefined`: nothing, or
   * a row whose home cannot be derived — then NOTHING is dropped this pass, a stub is never left naming a missing row).
   */
  const retainedRows = (folded: Awaited<ReturnType<typeof foldPartitionFile>>) => {
    if (!folded || !ports.retention?.length) return undefined;
    const result = applyJournalRetention(folded, ports.retention, nowOf());
    if (result.dropped.length === 0) return undefined;
    const byKey = new Map(folded.records.map((row) => [recordKey(row.entityType, row.id), row]));
    const deletions: Array<{ entityType: LocalEntityType; id: string; home: RecordIndexKey }> = [];
    for (const gone of result.dropped) {
      const row = byKey.get(recordKey(gone.entityType, gone.id));
      const partition = ports.partitions?.find((candidate) => candidate.index.entityType === gone.entityType);
      const home = row && partition ? stubOf(partition as RecordPartition, row)?.home : undefined;
      if (home === undefined) return undefined;
      deletions.push({ entityType: gone.entityType, id: gone.id, home });
    }
    return { snapshot: result.snapshot, deletions };
  };

  return {
    due() {
      const ids: string[] = [];
      for (const [id, pointer] of ports.pointers.entries()) if (shouldCompactJournal(tailOf(pointer), policy)) ids.push(id);
      return ids;
    },

    async compact(partitionId) {
      const before = ports.pointers.get(partitionId);
      if (!before || !shouldCompactJournal(tailOf(before), policy)) return false;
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
        return false;
      }
      // The SAME retention table as the main fold (`applyJournalRetention`): rows it forgets are left out of the new generation.
      const retained = retainedRows(folded);
      if (retained) folded = retained.snapshot;
      const generation = mintJournalGeneration();
      const finalName = partitionFileName(partitionTypeOf(partitionId), partitionId.slice(partitionId.indexOf("\u0000") + 1), generation);
      const finalPath = nodePath.join(ports.directory, partitionRelativePath(finalName));
      const temporary = nodePath.join(ports.directory, partitionRelativePath(partitionTempName(finalName, generation)));
      const written = await writeFrameFile(temporary, snapshotFrames(folded ?? emptySnapshot(), yieldToEventLoop, undefined, generation));
      try {
        return await ports.exclusive(async () => {
          const now = ports.pointers.get(partitionId);
          if (!now || now.file !== before.file || now.generation !== before.generation || now.length < before.length) {
            await fs.rm(temporary, { force: true });
            return false;
          }
          if (retained && retained.deletions.length > 0) {
            // A frame landed since the fold: it may have updated a row the temp leaves out. Keep everything this pass.
            if (now.length !== before.length) {
              await fs.rm(temporary, { force: true });
              return false;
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
          return true;
        });
      } catch (error) {
        await fs.rm(temporary, { force: true }).catch(() => undefined);
        throw error;
      }
    },
  };
}

const emptySnapshot = () => ({ records: [], events: [], mappings: [], receipts: [], conflicts: [], cursors: {}, nextSequence: 1 });
