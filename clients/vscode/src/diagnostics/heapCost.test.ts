import { beforeEach, describe, expect, it, vi } from "vitest";
import { clearJournal, journalTail } from "../knowledge/knowledgeJournal";
import type { LagSampler } from "../knowledge/review/reviewHostLag";
import { HEAP_COST_KEPT, heapCostLine, largestHeapCosts, resetHeapCosts, startHeapCost, useHeapCostSink, withHeapCost, type HeapCost } from "./heapCost";
import { createPhaseHeapCost } from "./heapCostPhases";

const MB = 1048576;
const lagOf = (maxMs: number): LagSampler => () => ({ enable: () => true, disable: vi.fn(() => true), max: maxMs * 1e6, mean: 1e6, percentile: () => maxMs * 1e6 });

/** A heap that reads each value of `readings` in turn (the last one repeats). */
const heapReading = (...readings: number[]) => { let i = 0; return () => readings[Math.min(i++, readings.length - 1)]!; };

beforeEach(() => {
  resetHeapCosts();
  clearJournal();
  useHeapCostSink(undefined);
});

describe("withHeapCost", () => {
  it("reports the heap before and after, the longest stall and the wall time, and returns the result", async () => {
    const records: HeapCost[] = [];
    let t = 1000;
    const result = await withHeapCost("view.load", async () => { t += 250; return "answer"; }, {
      readHeap: heapReading(100 * MB, 160 * MB), now: () => t, lagSampler: lagOf(120), record: (c) => records.push(c),
    });
    expect(result).toBe("answer");
    expect(records).toHaveLength(1);
    expect(records[0]).toMatchObject({ op: "view.load", heapUsed: 160 * MB, delta: 60 * MB, lagMax: 120, ms: 250, lag: { maxMs: 120 } });
  });

  it("writes one `op heapUsed=… delta=… lagMax=…` line to the sink and the journal", async () => {
    const lines: string[] = [];
    useHeapCostSink((l) => lines.push(l));
    // Migrated for the log thresholds (`worthLogging`): a 80 MB delta is above the 64 MB line, so it is written.
    await withHeapCost("review.plan", () => 1, { readHeap: heapReading(10 * MB, 90 * MB), lagSampler: lagOf(7) });
    expect(lines).toEqual(["review.plan heapUsed=90.0MB delta=+80.0MB lagMax=7ms"]);
    expect(journalTail(1)[0]).toMatch(/heap: op=review\.plan heapUsed=\d+ delta=\d+ lagMax=7/);
  });

  it("records the cost and rethrows when the operation throws, and stops the lag sampler", async () => {
    const disable = vi.fn(() => true);
    const sampler: LagSampler = () => ({ enable: () => true, disable, max: 0, mean: 0, percentile: () => 0 });
    const records: HeapCost[] = [];
    await expect(withHeapCost("boom", () => { throw new Error("nope"); }, { readHeap: heapReading(1, 2), lagSampler: sampler, record: (c) => records.push(c) })).rejects.toThrow("nope");
    expect(records).toHaveLength(1);
    expect(disable).toHaveBeenCalled();
  });

  it("a sink that throws never fails the operation", async () => {
    await expect(withHeapCost("x", () => 5, { record: () => { throw new Error("disk full"); } })).resolves.toBe(5);
  });

  it("formats a negative delta with its sign", () => {
    expect(heapCostLine({ op: "gc", heapUsed: 50 * MB, delta: -30 * MB, lagMax: 0, ms: 1 })).toBe("gc heapUsed=50.0MB delta=-30.0MB lagMax=0ms");
  });
});

describe("the session record", () => {
  it(`keeps the ${HEAP_COST_KEPT} largest deltas, biggest first`, async () => {
    const deltas = [5, 90, 20, 1, 70, 40, 3];
    for (const [i, d] of deltas.entries()) await withHeapCost(`op${i}`, () => 0, { readHeap: heapReading(0, d * MB), record: () => undefined });
    expect(largestHeapCosts().map((c) => c.delta / MB)).toEqual([90, 70, 40, 20, 5]);
    expect(largestHeapCosts()).toHaveLength(HEAP_COST_KEPT);
  });

  it("hands out copies: editing the answer does not change the record", async () => {
    await withHeapCost("a", () => 0, { readHeap: heapReading(0, MB), record: () => undefined });
    largestHeapCosts()[0]!.delta = -1;
    expect(largestHeapCosts()[0]!.delta).toBe(MB);
  });
});

describe("startHeapCost", () => {
  it("reads the stall so far while running, and finishes once", () => {
    const record = vi.fn();
    const handle = startHeapCost("trace", { readHeap: heapReading(0, MB), lagSampler: lagOf(33), record });
    expect(handle.lag()?.maxMs).toBe(33);
    const first = handle.finish();
    expect(handle.finish()).toBe(first);
    expect(record).toHaveBeenCalledTimes(1);
  });
});

describe("createPhaseHeapCost", () => {
  it("opens a phase on the first event naming it, closes it when another does, and at the end", () => {
    const records: HeapCost[] = [];
    const phases = createPhaseHeapCost("review.run", { readHeap: heapReading(0), lagSampler: lagOf(1), record: (c) => records.push(c) });
    phases.enter("extract");
    phases.enter("extract"); // a repeat of the open phase changes nothing
    expect(records).toEqual([]);
    phases.enter("judge");
    expect(records.map((r) => r.op)).toEqual(["review.run.extract"]);
    phases.end();
    phases.end();
    expect(records.map((r) => r.op)).toEqual(["review.run.extract", "review.run.judge"]);
  });
});
