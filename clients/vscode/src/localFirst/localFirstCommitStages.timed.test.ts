/**
 * Stage timing accuracy: each stage measures only its OWN span (no double counting), and the open is never attributed to
 * the commit that happened to trigger it.
 */

import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import nodePath from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { newLocalRecord } from "@builderforce/local-first";
import { createDurableLocalFirstStore } from "./durableLocalFirstStore";
import { createCommitStages } from "./localFirstCommitStages";
import type { JournalStageTiming } from "./localFirstJournalTypes";

const directories: string[] = [];
afterEach(async () => {
  vi.restoreAllMocks();
  await Promise.all(directories.splice(0).map((root) => rm(root, { recursive: true, force: true })));
});
const directory = async (): Promise<string> => {
  const root = await mkdtemp(nodePath.join(tmpdir(), "bf-stage-timing-"));
  directories.push(root);
  return root;
};
const put = (id: string) => newLocalRecord({ id, entityType: "ticket", payload: { title: id }, deviceId: "d" });

describe("createCommitStages.timed", () => {
  const withClock = (readings: number[]): void => {
    const next = readings[Symbol.iterator]();
    vi.spyOn(Date, "now").mockImplementation(() => next.next().value as number);
  };

  it("emits the span's wall time less the stages emitted inside it", async () => {
    const seen: JournalStageTiming[] = [];
    const stages = createCommitStages((timing) => seen.push(timing));
    withClock([1_000, 1_100]); // 100 ms from start to end
    await stages.timed("outer", async () => {
      stages.sink({ stage: "inner", ms: 70 });
    });
    expect(seen).toEqual([{ stage: "inner", ms: 70 }, { stage: "outer", ms: 30 }]);
  });

  it("nests: a parent excludes its child's OWN time, which already excluded the grandchild's", async () => {
    const seen: JournalStageTiming[] = [];
    const stages = createCommitStages((timing) => seen.push(timing));
    withClock([0, 10, 90, 100]); // outer 0..100, middle 10..90
    await stages.timed("outer", async () => {
      await stages.timed("middle", async () => { stages.sink({ stage: "leaf", ms: 50 }); });
    });
    const own = Object.fromEntries(seen.map((timing) => [timing.stage, timing.ms]));
    expect(own).toEqual({ leaf: 50, middle: 30, outer: 20 });
    expect(own.leaf! + own.middle! + own.outer!).toBe(100); // the stages add up to the wall time, never past it
  });

  it("never reports a negative span, names the result, and still emits when the work throws", async () => {
    const seen: JournalStageTiming[] = [];
    const stages = createCommitStages((timing) => seen.push(timing));
    withClock([0, 5]);
    await stages.timed("clamped", async () => { stages.sink({ stage: "overshoot", ms: 50 }); return 3; }, (result) => `${result} rows`);
    withClock([0, 8]);
    await expect(stages.timed("failing", async () => { throw new Error("boom"); }, () => "never asked")).rejects.toThrow("boom");
    expect(seen.find((timing) => timing.stage === "clamped")).toEqual({ stage: "clamped", ms: 0, detail: "3 rows" });
    expect(seen.find((timing) => timing.stage === "failing")).toEqual({ stage: "failing", ms: 8 });
  });
});

describe("the store's commit stages", { timeout: 30_000 }, () => {
  it("regression: the open is not attributed to the commit that triggered it (ensureOpen runs before the stages begin)", async () => {
    const root = await directory();
    const reports: string[] = [];
    const store = createDurableLocalFirstStore(root, { onSlowCommit: (_ms, _bytes, stages) => reports.push(stages) });
    await store.transact(async (tx) => {
      await new Promise((resolve) => setTimeout(resolve, 300));
      await tx.put(put("first"));
    });
    expect(reports).toHaveLength(1);
    expect(reports[0]).not.toContain("import.open");
    expect(reports[0]).toContain("commit.refresh");
  });

  it("regression: a commit's stages add up to no more than its wall time (nothing is counted twice)", async () => {
    const root = await directory();
    const timings: JournalStageTiming[] = [];
    const store = createDurableLocalFirstStore(root, { onStageTiming: (timing) => timings.push(timing) });
    await store.transact(async (tx) => { await tx.put(put("warm")); }); // opens, writes the base frame
    const mark = timings.length;
    const started = Date.now();
    await store.transact(async (tx) => {
      await new Promise((resolve) => setTimeout(resolve, 100));
      await tx.put(put("measured"));
    });
    const wall = Date.now() - started;
    const stages = timings.slice(mark);
    const summed = stages.reduce((sum, timing) => sum + timing.ms, 0);
    expect(stages.map((timing) => timing.stage)).toEqual(expect.arrayContaining(["commit.lock", "commit.refresh", "commit.serialize", "commit.write", "commit.fsync", "commit.total"]));
    // Each stage rounds down to whole milliseconds, so the sum can only fall short of the wall time, never pass it by more than the rounding.
    expect(summed).toBeLessThanOrEqual(wall + stages.length);
    // The transaction's own span covers the 100 ms callback it ran.
    expect(stages.find((timing) => timing.stage === "commit.total")!.ms).toBeGreaterThanOrEqual(90);
  });
});
