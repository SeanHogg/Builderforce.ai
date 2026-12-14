import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import nodePath from "node:path";
import { expect, it, vi } from "vitest";
import {
  EMPTY_LOCAL_FIRST_SNAPSHOT, encodeDeltaFrame, newLocalRecord, partitionIdOf, stubOf, type LocalFirstDelta,
} from "@builderforce/local-first";
import { compactJournal } from "./localFirstCompaction";
import { createNodeJournalIo } from "./localFirstJournalIo";
import { createPartitionCommit, PointerTracker } from "./localFirstPartitionCommit";
import { createPartitionCompactor } from "./localFirstPartitionCompaction";
import { foldPartitionFile } from "./localFirstPartitionFiles";
import { PROJECT_DATA_PARTITION } from "./projectDataSnapshots";

const occurredAt = "2026-12-13T00:00:00Z";

it("regression: restoring the same journal generation and rewriting to the same length invalidates a main fold", async () => {
  const directory = await mkdtemp(nodePath.join(tmpdir(), "bf-main-rollback-fold-"));
  try {
    const io = createNodeJournalIo(directory);
    await io.compact(EMPTY_LOCAL_FIRST_SNAPSHOT);
    const prefix = io.committedBytes();
    const generation = io.identity()?.generation;
    const row = (id: string) => newLocalRecord({ id, occurredAt, entityType: "ticket", payload: {}, deviceId: "d" });
    await io.append(encodeDeltaFrame({ records: [row("bad")] }), { sync: false });
    const observed = io.committedBytes();
    const published = await compactJournal({
      io, policy: { maxFrames: 1 }, view: () => ({ ...EMPTY_LOCAL_FIRST_SNAPSHOT, records: [row("bad")] }),
      exclusive: async (work) => {
        await io.truncate(prefix);
        await io.open();
        await io.append(encodeDeltaFrame({ records: [row("new")] }));
        expect(io.identity()?.generation).toBe(generation);
        expect(io.committedBytes()).toBe(observed);
        return work();
      },
    });
    expect(published).toBe(false);
    expect((await io.open()).latest?.records.map(r => r.id)).toEqual(["new"]);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

it("regression: a partition fold discards a pointer whose exact offsets were reused across a main journal reload", async () => {
  const directory = await mkdtemp(nodePath.join(tmpdir(), "bf-partition-rollback-fold-"));
  try {
    const id = partitionIdOf("project-data-snapshot", "run-learning");
    const pointers = new PointerTracker();
    const onDamaged = (_id: string, _pointer: unknown, reason: string) => { throw new Error(reason); };
    const commit = createPartitionCommit({ directory, pointers, types: [{ entityType: "project-data-snapshot" }], onDamaged });
    const put = async (name: string) => {
      const row = newLocalRecord({ id: JSON.stringify(["run-learning", name, "p"]), occurredAt,
        entityType: "project-data-snapshot", deviceId: "d", payload: { name } });
      const delta: LocalFirstDelta = { records: [row], stubs: [stubOf(PROJECT_DATA_PARTITION, row)!] };
      await commit.prepare(delta, false, () => EMPTY_LOCAL_FIRST_SNAPSHOT);
      commit.committed(delta);
    };
    await put("base");
    const prefix = pointers.get(id)!;
    await put("lost");
    const speculative = pointers.get(id)!;
    const publish = vi.fn(async () => undefined);
    const compactor = createPartitionCompactor({
      directory, pointers, policy: { maxFrames: 1 }, commitMain: publish, onDamaged,
      onBackgroundError: error => { throw error; },
      exclusive: async work => {
        pointers.seed({ [id]: prefix }); // catch-up to the restored main journal
        await put("kept"); // overwrites the failed partition frame at its old offset
        expect(pointers.get(id)).toEqual(speculative);
        return work();
      },
    });
    expect(await compactor.compact(id)).toBe(false);
    expect(publish).not.toHaveBeenCalled();
    const current = pointers.get(id)!;
    const final = await foldPartitionFile(nodePath.join(directory, current.file), current.length);
    expect(final?.records.map(row => row.payload)).toEqual([{ name: "base" }, { name: "kept" }]);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});
