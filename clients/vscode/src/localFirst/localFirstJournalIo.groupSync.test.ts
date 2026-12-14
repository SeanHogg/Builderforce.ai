import nodeFs from "node:fs";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import nodePath from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { decodeJournalFrames, encodeJournalFrame } from "@builderforce/local-first";
import { createNodeJournalIo } from "./localFirstJournalIo";
import type { JournalStageTiming } from "./localFirstJournalTypes";

const directories: string[] = [];

async function directory(): Promise<string> {
  const created = await mkdtemp(nodePath.join(tmpdir(), "bf-journal-group-"));
  directories.push(created);
  return created;
}

const empty = { records: [], events: [], mappings: [], receipts: [], conflicts: [], cursors: {}, nextSequence: 1 };

afterEach(async () => {
  vi.restoreAllMocks();
  await Promise.all(directories.splice(0).map((root) => rm(root, { recursive: true, force: true })));
});

describe("journal io: the group commit's unsynced append, its one fsync, its rollback", () => {
  it("regression: unsynced appends fsync nothing; one sync() is the batch's ONE fsync", async () => {
    const root = await directory();
    const timings: JournalStageTiming[] = [];
    const io = createNodeJournalIo(root, { onStageTiming: (timing) => timings.push(timing) });
    await io.open();
    for (let sequence = 1; sequence <= 5; sequence++) await io.append(encodeJournalFrame({ ...empty, nextSequence: sequence }), { sync: false });
    expect(timings.filter((timing) => timing.stage === "commit.write")).toHaveLength(5);
    expect(timings.filter((timing) => timing.stage === "commit.fsync")).toHaveLength(0);
    await io.sync();
    expect(timings.filter((timing) => timing.stage === "commit.fsync")).toHaveLength(1);
    expect(io.frames()).toBe(5);
    expect(decodeJournalFrames(new Uint8Array(nodeFs.readFileSync(io.journalFile))).map((frame) => frame.nextSequence)).toEqual([1, 2, 3, 4, 5]);
  });

  it("a plain append still fsyncs its own frame (the open's merges, promotion and recovery commits)", async () => {
    const root = await directory();
    const timings: JournalStageTiming[] = [];
    const io = createNodeJournalIo(root, { onStageTiming: (timing) => timings.push(timing) });
    await io.append(encodeJournalFrame(empty));
    expect(timings.filter((timing) => timing.stage === "commit.fsync")).toHaveLength(1);
  });

  it("truncate cuts the FILE back without moving what the io tracks, so the next tail read reloads", async () => {
    const root = await directory();
    const io = createNodeJournalIo(root);
    await io.open();
    await io.append(encodeJournalFrame(empty));
    const kept = io.committedBytes();
    await io.append(encodeJournalFrame({ ...empty, nextSequence: 2 }), { sync: false });
    const tracked = io.committedBytes();
    await io.truncate(kept);
    expect(nodeFs.statSync(io.journalFile).size).toBe(kept);
    expect(io.committedBytes()).toBe(tracked);
    expect((await io.readTail()).kind).toBe("reload");
    expect((await io.load()).frames).toBe(1);
  });
});
