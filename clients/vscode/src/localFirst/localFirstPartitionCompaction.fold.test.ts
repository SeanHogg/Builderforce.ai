/**
 * Partition compaction with retention: a deleted row's home is the home of the partition id it lives in, and a partition that
 * another window writes to whenever a fold is tried still folds (bounded retries, then a plain fold on the next idle pass).
 * Real partition files, written through the real commit protocol.
 */

import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import nodePath from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { newLocalRecord, partitionIdOf, stubOf, type LocalFirstDelta, type LocalFirstSnapshot, type LocalRecord } from "@builderforce/local-first";
import { createPartitionCommit, PointerTracker } from "./localFirstPartitionCommit";
import { MAX_FOLD_ATTEMPTS, createPartitionCompactor, homeOfPartitionId } from "./localFirstPartitionCompaction";
import { foldPartitionFile } from "./localFirstPartitionFiles";
import { VSIX_JOURNAL_RETENTION } from "./localFirstRetentionRules";
import { PROJECT_DATA_PARTITION } from "./projectDataSnapshots";

const OLD = "2020-01-01T00:00:00.000Z";
const PARTITION_ID = partitionIdOf("project-data-snapshot", "run-learning");

const directories: string[] = [];
afterEach(async () => {
  await Promise.all(directories.splice(0).map((root) => rm(root, { recursive: true, force: true })));
});

/** An expired run-learning receipt (the retention table forgets it). */
const receipt = (name: string): LocalRecord =>
  ({ ...newLocalRecord({ id: JSON.stringify(["run-learning", name, "p"]), entityType: "project-data-snapshot", payload: { runId: name }, deviceId: "d" }), occurredAt: OLD, updatedAt: OLD });

describe("homeOfPartitionId", () => {
  it("is what a partition id names, whatever the home looks like", () => {
    expect(homeOfPartitionId(partitionIdOf("usage", "chat-1"))).toBe("chat-1");
    expect(homeOfPartitionId(partitionIdOf("message", 7))).toBe("7");
    expect(homeOfPartitionId(PARTITION_ID)).toBe("run-learning");
  });
});

describe("partition fold with retention", { timeout: 30_000 }, () => {
  /** A partition holding 4 expired receipts (4 frames), and a compactor over it whose lock hook can land a frame first. */
  const fixture = async (landOnLock: () => boolean) => {
    const root = await mkdtemp(nodePath.join(tmpdir(), "bf-partition-fold-"));
    directories.push(root);
    const pointers = new PointerTracker();
    const commit = createPartitionCommit({ directory: root, pointers, types: [{ entityType: "project-data-snapshot" }], onDamaged: (_id, _pointer, reason) => { throw new Error(reason); } });
    const put = async (name: string): Promise<void> => {
      const row = receipt(name);
      const delta: LocalFirstDelta = { records: [row], stubs: [stubOf(PROJECT_DATA_PARTITION, row)!] };
      await commit.prepare(delta, false, () => { throw new Error("not a first commit"); });
      commit.committed(delta);
    };
    for (const name of ["r1", "r2", "r3", "r4"]) await put(name);
    const mainCommits: LocalFirstDelta[] = [];
    let landed = 0;
    const compactor = createPartitionCompactor({
      directory: root,
      pointers,
      policy: { maxFrames: 3 },
      retention: VSIX_JOURNAL_RETENTION,
      // Another window's commit lands between the fold and the lock.
      exclusive: async (work) => { if (landOnLock()) await put(`late${(landed += 1)}`); return work(); },
      commitMain: async (delta) => {
        mainCommits.push(delta);
        await commit.prepare(delta, false, () => { throw new Error("not a first commit"); }); // a deletion's partition frame
        commit.committed(delta);
      },
      onDamaged: (_id, _pointer, reason) => { throw new Error(reason); },
      onBackgroundError: (error) => { throw error; },
    });
    const rowsOf = async (): Promise<string[]> => {
      const pointer = pointers.get(PARTITION_ID)!;
      const folded = await foldPartitionFile(nodePath.join(root, pointer.file), pointer.length);
      return ((folded as LocalFirstSnapshot | undefined)?.records ?? []).map((row) => (row.payload as { runId: string }).runId).sort();
    };
    return { compactor, pointers, mainCommits, rowsOf };
  };

  it("regression: a deleted row is deleted from the home its PARTITION ID names (not one derived from the row again)", async () => {
    const { compactor, mainCommits, rowsOf } = await fixture(() => false);
    expect(compactor.due()).toEqual([PARTITION_ID]);
    expect(await compactor.compact(PARTITION_ID)).toBe(true);
    const deletion = mainCommits.find((delta) => delta.deletedStubs?.length);
    expect(deletion?.deletedStubs?.map((gone) => gone.home)).toEqual(Array(4).fill(homeOfPartitionId(PARTITION_ID)));
    expect(deletion?.deletedRecords).toHaveLength(4);
    expect(await rowsOf()).toEqual([]); // every expired receipt was forgotten by the fold
  });

  it("regression: a frame that lands once makes the pass busy, the bounded retry judges the new end and folds", async () => {
    let lands = 1;
    const { compactor, mainCommits } = await fixture(() => lands-- > 0);
    expect(await compactor.compact(PARTITION_ID)).toBe(true);
    const deleted = mainCommits.find((delta) => delta.deletedStubs?.length)!.deletedStubs!.map((gone) => gone.id);
    expect(deleted.some((id) => id.includes("late1"))).toBe(true); // the landed row was judged too
  });

  it("regression: a partition written to whenever a fold is tried is deferred, then folds plain on the next idle pass", async () => {
    const { compactor, pointers, mainCommits, rowsOf } = await fixture(() => true);
    const generationBefore = pointers.get(PARTITION_ID)!.generation;
    // Every attempt of the pass is busy: nothing published, nothing deleted, the partition is still named due.
    expect(await compactor.compact(PARTITION_ID)).toBe(false);
    expect(mainCommits).toEqual([]);
    expect(pointers.get(PARTITION_ID)!.generation).toBe(generationBefore);
    expect(MAX_FOLD_ATTEMPTS).toBeGreaterThan(1);
    expect(compactor.due()).toEqual([PARTITION_ID]);
    // The idle pass folds it even though a frame lands again: a plain fold forgets nothing, so it is carried over.
    expect(await compactor.compact(PARTITION_ID)).toBe(true);
    expect(pointers.get(PARTITION_ID)!.generation).not.toBe(generationBefore);
    expect((await rowsOf()).length).toBeGreaterThanOrEqual(4); // nothing was lost
  });
});
