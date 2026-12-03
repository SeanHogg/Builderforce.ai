/**
 * hostHeapBudget.resample.test.ts — the gate does not refuse on a reading that is mostly garbage: it prefers the heap right after
 * the last major GC, and an async caller re-reads once after a short wait before it refuses.
 */

import { afterEach, describe, expect, it, vi } from "vitest";
import {
  admitHeavy, admitHeavyResampled, heapFigure, hostHeapBudget, noteMajorGc, observeMajorGc, POST_GC_FRESH_MS, resetHostHeapBudget, RESAMPLE_MS, setHostHeapBudget,
} from "./hostHeapBudget";
import { clearJournal, journalTail } from "./knowledgeJournal";

const MB = 1048576;

afterEach(() => { resetHostHeapBudget(); clearJournal(); });

describe("the post-GC figure", () => {
  it("regression: a heap that is over budget only in garbage (a fresh post-GC reading under it) is admitted", () => {
    const deps = { readHeap: () => 2000 * MB, budgetBytes: 1600 * MB, now: () => 10_000, postGc: () => ({ bytes: 900 * MB, at: 9_000 }) };
    expect(heapFigure(deps)).toBe(900 * MB);
    expect(admitHeavy("indexer.pass", deps)).toEqual({ admitted: true });
  });

  it("a post-GC reading older than the freshness window is ignored", () => {
    const deps = { readHeap: () => 2000 * MB, budgetBytes: 1600 * MB, now: () => 10_000 + POST_GC_FRESH_MS + 1, postGc: () => ({ bytes: 900 * MB, at: 10_000 }) };
    expect(heapFigure(deps)).toBe(2000 * MB);
    expect(admitHeavy("indexer.pass", deps)).toMatchObject({ admitted: false, usedBytes: 2000 * MB });
  });

  it("never judges higher than the heap in use now", () => {
    expect(heapFigure({ readHeap: () => 500 * MB, now: () => 5, postGc: () => ({ bytes: 3000 * MB, at: 4 }) })).toBe(500 * MB);
  });

  it("noteMajorGc feeds the module's own post-GC reading", () => {
    noteMajorGc(700 * MB, Date.now());
    expect(heapFigure({ readHeap: () => 5000 * MB })).toBe(700 * MB);
  });

  it("observeMajorGc reports a runtime that cannot observe, and returns a stop that does nothing", () => {
    const onError = vi.fn();
    // `performance.observe` of an unknown entry type throws on a runtime without it; either way the call never throws.
    const stop = observeMajorGc(onError);
    expect(typeof stop).toBe("function");
    stop();
  });
});

describe("admitHeavyResampled", () => {
  it("re-reads once after the wait; a heap that freed meanwhile is admitted and nothing is journaled", async () => {
    const reads = [2000 * MB, 1000 * MB];
    const wait = vi.fn(async () => undefined);
    const admission = await admitHeavyResampled("review.start", { readHeap: () => reads.shift() ?? 1000 * MB, budgetBytes: 1600 * MB, wait });
    expect(admission).toEqual({ admitted: true });
    expect(wait).toHaveBeenCalledWith(RESAMPLE_MS);
    expect(journalTail(5)).toEqual([]);
  });

  it("refuses (and journals) only when the second reading is still over", async () => {
    const wait = vi.fn(async () => undefined);
    const admission = await admitHeavyResampled("review.start", { readHeap: () => 2000 * MB, budgetBytes: 1600 * MB, wait });
    expect(admission).toMatchObject({ admitted: false, code: "host_memory_low" });
    expect(wait).toHaveBeenCalledTimes(1);
    expect(journalTail(5).filter((l) => l.includes("heap-admission"))).toHaveLength(1);
  });

  it("does not wait at all when the first reading is under the budget", async () => {
    const wait = vi.fn(async () => undefined);
    expect(await admitHeavyResampled("x", { readHeap: () => MB, budgetBytes: 2 * MB, wait })).toEqual({ admitted: true });
    expect(wait).not.toHaveBeenCalled();
  });
});

describe("the budget setting seam", () => {
  it("setHostHeapBudget changes the budget in force and undefined restores the default", () => {
    const before = hostHeapBudget();
    setHostHeapBudget(1600 * MB);
    expect(hostHeapBudget()).toBe(1600 * MB);
    setHostHeapBudget(undefined);
    expect(hostHeapBudget()).toBe(before);
  });
});
