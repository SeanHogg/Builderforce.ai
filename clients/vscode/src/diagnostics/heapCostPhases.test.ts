import { describe, expect, it, vi } from "vitest";
import type { LagSampler } from "../knowledge/review/reviewHostLag";
import type { HeapCost } from "./heapCost";
import { createPhaseHeapCost } from "./heapCostPhases";

const MB = 1048576;
const lag: LagSampler = () => ({ enable: () => true, disable: vi.fn(() => true), max: 0, mean: 0, percentile: () => 0 });

/** A heap that grows 10 MB on every read. */
const growing = () => { let n = 0; return () => (n++) * 10 * MB; };

describe("createPhaseHeapCost", () => {
  it("names each phase `<prefix>.<phase>` and measures the heap across it", () => {
    const records: HeapCost[] = [];
    const phases = createPhaseHeapCost("review.run", { readHeap: growing(), lagSampler: lag, record: (c) => records.push(c) });
    phases.enter("extract");
    phases.end();
    expect(records).toHaveLength(1);
    expect(records[0]).toMatchObject({ op: "review.run.extract", delta: 10 * MB });
  });

  it("end() with no phase open records nothing", () => {
    const record = vi.fn();
    createPhaseHeapCost("p", { record }).end();
    expect(record).not.toHaveBeenCalled();
  });

  it("a phase entered again after another is a new measurement", () => {
    const records: HeapCost[] = [];
    const phases = createPhaseHeapCost("p", { readHeap: growing(), lagSampler: lag, record: (c) => records.push(c) });
    phases.enter("a");
    phases.enter("b");
    phases.enter("a");
    phases.end();
    expect(records.map((r) => r.op)).toEqual(["p.a", "p.b", "p.a"]);
  });
});
