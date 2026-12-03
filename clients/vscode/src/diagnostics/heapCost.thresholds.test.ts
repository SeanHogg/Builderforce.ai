/**
 * heapCost.thresholds.test.ts — the cost meter keeps EVERY record but writes a log line / journal entry only above the thresholds
 * (a heap delta of 64 MB, a stall of 200 ms, or 2 s of wall time), and reports a record that could not be written.
 */

import { beforeEach, describe, expect, it, vi } from "vitest";
import { clearJournal, journalTail } from "../knowledge/knowledgeJournal";
import type { LagSampler } from "../knowledge/review/reviewHostLag";
import {
  largestHeapCosts, LOG_DELTA_BYTES, LOG_LAG_MS, LOG_WALL_MS, resetHeapCosts, useHeapCostSink, withHeapCost, worthLogging, type HeapCost,
} from "./heapCost";

const MB = 1048576;
const lagOf = (maxMs: number): LagSampler => () => ({ enable: () => true, disable: () => true, max: maxMs * 1e6, mean: 1e6, percentile: () => maxMs * 1e6 });
const cost = (over: Partial<HeapCost>): HeapCost => ({ op: "x", heapUsed: 0, delta: 0, lagMax: 0, ms: 0, ...over });

beforeEach(() => { resetHeapCosts(); clearJournal(); useHeapCostSink(undefined); });

describe("worthLogging", () => {
  it("is false below every threshold and true at each one", () => {
    expect(worthLogging(cost({ delta: LOG_DELTA_BYTES - 1, lagMax: LOG_LAG_MS - 1, ms: LOG_WALL_MS - 1 }))).toBe(false);
    expect(worthLogging(cost({ delta: LOG_DELTA_BYTES }))).toBe(true);
    expect(worthLogging(cost({ lagMax: LOG_LAG_MS }))).toBe(true);
    expect(worthLogging(cost({ ms: LOG_WALL_MS }))).toBe(true);
  });
});

describe("the default destination", () => {
  it("regression: a cheap operation is kept for the session's largest but writes no log line and no journal entry", async () => {
    const lines: string[] = [];
    useHeapCostSink((l) => lines.push(l));
    let reads = 0;
    await withHeapCost("cheap", () => 1, { readHeap: () => (reads++ === 0 ? 10 * MB : 12 * MB), lagSampler: lagOf(5) });
    expect(lines).toEqual([]);
    expect(journalTail(10)).toEqual([]);
    expect(largestHeapCosts().map((c) => c.op)).toEqual(["cheap"]);
  });

  it("an operation over a threshold writes its line and journal entry", async () => {
    const lines: string[] = [];
    useHeapCostSink((l) => lines.push(l));
    await withHeapCost("stall", () => 1, { readHeap: () => MB, lagSampler: lagOf(300) });
    expect(lines).toHaveLength(1);
    expect(journalTail(10).some((l) => l.includes("heap:") && l.includes("op=stall"))).toBe(true);
  });
});

describe("a record that cannot be written", () => {
  it("is reported through onError and never fails the operation", async () => {
    const onError = vi.fn();
    await expect(withHeapCost("x", () => 7, { record: () => { throw new Error("disk full"); }, onError })).resolves.toBe(7);
    expect(onError).toHaveBeenCalledWith(expect.objectContaining({ message: "disk full" }), expect.objectContaining({ op: "x" }));
  });

  it("without onError it lands in the journal", async () => {
    await withHeapCost("y", () => 1, { record: () => { throw new Error("disk full"); } });
    expect(journalTail(5).some((l) => l.includes("heap-error") && l.includes("disk full"))).toBe(true);
  });
});
