import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import nodePath from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { newLocalRecord } from "@builderforce/local-first";
import { createDurableLocalFirstStore } from "./durableLocalFirstStore";
import type { JournalStageTiming } from "./localFirstJournalTypes";

const directories: string[] = [];

async function directory(): Promise<string> {
  const created = await mkdtemp(nodePath.join(tmpdir(), "bf-durable-cost-"));
  directories.push(created);
  return created;
}

afterEach(async () => {
  vi.restoreAllMocks();
  await Promise.all(directories.splice(0).map((root) => rm(root, { recursive: true, force: true })));
});

const row = (id: string, extra = "") => newLocalRecord({ id, entityType: "ticket", payload: { title: id, body: extra }, deviceId: "device-1" });

/** A run checkpoint's shape: the execution row with a ~10 KB resume state. */
const checkpoint = (step: number) => newLocalRecord({
  id: "run-1",
  entityType: "execution",
  payload: { status: "running", checkpoint: { step, safeToResume: false, state: { ask: "x".repeat(10_000) } } },
  deviceId: "device-1",
});

interface CommitWork {
  /** `structuredClone` calls (every row copy the store makes). */
  clones: number;
  /** The bytes of the frame the commit serialized (`commit.serialize`'s detail). */
  frameBytes: string[];
  /** Whole-journal reads (a reload is O(store)). */
  reloads: number;
}

/** The work ONE 1-record commit does on a store already holding `rows` rows, counted, never timed. */
async function workOfOneCommit(rows: number): Promise<CommitWork> {
  const root = await directory();
  const timings: JournalStageTiming[] = [];
  const store = createDurableLocalFirstStore(root, { onStageTiming: (timing) => timings.push(timing) });
  for (let start = 0; start < rows; start += 2_000) {
    await store.transact(async (tx) => {
      for (let index = start; index < Math.min(start + 2_000, rows); index++) await tx.put(row(`seed-${index}`, "y".repeat(200)));
    });
  }
  await store.transact(async (tx) => { await tx.put(checkpoint(1)); });
  await store.flush(); // nothing the seed queued (a compaction, a cache write) runs inside the measured commit
  timings.length = 0;
  const clone = vi.spyOn(globalThis, "structuredClone");
  await store.transact(async (tx) => {
    const run = await tx.get<{ checkpoint: { step: number } }>("execution", "run-1");
    await tx.put({ ...run!, version: run!.version + 1, payload: { ...run!.payload, checkpoint: { ...run!.payload.checkpoint, step: 2 } } }, run!.version);
  });
  const work: CommitWork = {
    clones: clone.mock.calls.length,
    frameBytes: timings.filter((timing) => timing.stage === "commit.serialize").map((timing) => timing.detail ?? ""),
    reloads: timings.filter((timing) => timing.stage === "import.load" || timing.stage === "commit.reload").length,
  };
  clone.mockRestore();
  return work;
}

describe("regression: a 1-record commit costs the same in a small store and a big one (2026-12-13 typing lag during a run)", { timeout: 60_000 }, () => {
  it("regression: the same row copies, the same frame bytes and no reload with 10 and with 10,000 rows in the store", async () => {
    const small = await workOfOneCommit(10);
    const big = await workOfOneCommit(10_000);
    expect(big).toEqual(small);
    expect(big.reloads).toBe(0);
    // Two copies of the one row (the read hands one out, the put keeps one), never one per stored row.
    expect(big.clones).toBeLessThan(10);
  });

  it("regression: encode is delta-only: the checkpoint's frame is its own size, not the store's", async () => {
    const big = await workOfOneCommit(10_000);
    expect(big.frameBytes).toHaveLength(1);
    const bytes = Number(/^(\d+) bytes$/.exec(big.frameBytes[0]!)?.[1]);
    expect(bytes).toBeGreaterThan(10_000); // the row's own ~10 KB resume state
    expect(bytes).toBeLessThan(12_000); // and nothing of the 10,000 rows (each ~0.3 KB: ~3 MB) beside it
  });
});
