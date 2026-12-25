/**
 * How compute use rides a model-request span (numbers only, nothing for an unmeasured request) and the ONE summary that reads
 * it back: a p50 per field over the requests that measured it, `unmeasured` when none did — never 0.
 */
import { describe, expect, it } from "vitest";
import {
  COMPUTE_COUNTER_KEYS, COMPUTE_NUMERIC_FIELDS, COMPUTE_ON_GPU_COUNTER, computeCounters, computeMeasured, formatComputeDevice,
  formatComputeField, parseComputeUse, readComputeNumber, summarizeComputeUse, workflowAttempts, type ComputeUse, type WorkflowMetric,
} from "../../src/index.js";

const use = (fields: Partial<ComputeUse>): ComputeUse => parseComputeUse({ device: "gpu", ...fields })!;

let seq = 0;
const span = (counters: Record<string, number> | undefined, operation: WorkflowMetric["operation"] = "model_request", status: WorkflowMetric["status"] = "completed"): WorkflowMetric => ({
  schemaVersion: 1, id: `1:${++seq}`, stage: "kernel", entryPoint: "test", step: 0, operation, status, startedAt: 1,
  ...(status === "running" ? {} : { endedAt: 2, durationMs: 1 }), ...(counters ? { counters } : {}),
});

describe("computeCounters", () => {
  it("carries each measured field under its compute key and the device as computeOnGpu", () => {
    const counters = computeCounters(use({ gpuBusyShare: 0.5, layersOffloaded: 0, layersTotal: 28, decodeTokensPerSec: 40 }));
    expect(counters).toEqual({
      [COMPUTE_ON_GPU_COUNTER]: 1, computeGpuBusyShare: 0.5, computeLayersOffloaded: 0, computeLayersTotal: 28, computeDecodeTokensPerSec: 40,
    });
  });

  it("records a CPU request as computeOnGpu 0", () => {
    expect(computeCounters(use({ device: "cpu" }))).toEqual({ [COMPUTE_ON_GPU_COUNTER]: 0 });
  });

  it("carries nothing for a request with no compute use (no zeros)", () => {
    expect(computeCounters(undefined)).toBeUndefined();
  });

  it("never carries the adapter name (spans are numbers only)", () => {
    const counters = computeCounters(use({ adapter: "Apple M3" }))!;
    expect(Object.values(counters).every((v) => typeof v === "number")).toBe(true);
    expect(Object.keys(counters)).toEqual([COMPUTE_ON_GPU_COUNTER]);
  });

  it("uses span-valid counter keys within the span's counter bound", () => {
    const keys = [COMPUTE_ON_GPU_COUNTER, ...COMPUTE_NUMERIC_FIELDS.map((f) => COMPUTE_COUNTER_KEYS[f])];
    for (const key of keys) expect(key).toMatch(/^[a-zA-Z][a-zA-Z0-9_]{0,63}$/);
    expect(new Set(keys).size).toBe(keys.length);
    expect(keys.length).toBeLessThanOrEqual(32);
  });
});

describe("summarizeComputeUse", () => {
  it("is all unmeasured over spans that carry no compute (a replay cell), never 0", () => {
    const summary = summarizeComputeUse([span(undefined), span(undefined)]);
    expect(summary.device).toBe("unmeasured");
    for (const field of COMPUTE_NUMERIC_FIELDS) expect(summary.fields[field]).toBe("unmeasured");
    expect(computeMeasured(summary)).toBe(false);
    expect(formatComputeField(summary.fields.gpuBusyShare)).toBe("unmeasured");
    expect(formatComputeDevice(summary.device)).toBe("unmeasured");
  });

  it("takes each field's p50 over only the requests that measured it", () => {
    const summary = summarizeComputeUse([
      span(computeCounters(use({ gpuBusyShare: 0.2, decodeTokensPerSec: 30 }))),
      span(computeCounters(use({ gpuBusyShare: 0.6 }))),
      span(computeCounters(use({ device: "cpu", gpuBusyShare: 0.9, decodeTokensPerSec: 10 }))),
      span(undefined),
    ]);
    expect(summary.device).toEqual({ gpu: 2, cpu: 1 });
    expect(summary.fields.gpuBusyShare).toEqual({ p50: 0.6, samples: 3 });
    expect(summary.fields.decodeTokensPerSec).toEqual({ p50: 10, samples: 2 });
    expect(summary.fields.peakVramBytes).toBe("unmeasured");
    expect(computeMeasured(summary)).toBe(true);
  });

  it("reads closed model spans only: an opening or another operation's counters are not compute use", () => {
    const counters = computeCounters(use({ gpuBusyShare: 0.5 }));
    const summary = summarizeComputeUse([span(counters, "model_request", "running"), span(counters, "tool_selection")]);
    expect(summary.fields.gpuBusyShare).toBe("unmeasured");
    expect(summary.device).toBe("unmeasured");
  });

  it("reads the closing synthesis turn as a model request too", () => {
    const summary = summarizeComputeUse([span(computeCounters(use({ prefillTokensPerSec: 900 })), "model_synthesis")]);
    expect(summary.fields.prefillTokensPerSec).toEqual({ p50: 900, samples: 1 });
  });

  it("regression: attempts deduplicated per run count a live+durable span once", () => {
    const live = span(computeCounters(use({ gpuBusyShare: 0.4 })), "model_request", "running");
    const durable = { ...live, status: "completed" as const, endedAt: 2, durationMs: 1 };
    const summary = summarizeComputeUse(workflowAttempts([live, durable, { ...durable }]));
    expect(summary.device).toEqual({ gpu: 1, cpu: 0 });
    expect(summary.fields.gpuBusyShare).toEqual({ p50: 0.4, samples: 1 });
  });

  it("regression: two repeats whose span ids collide are both counted when deduplicated per repeat", () => {
    const repeat = (busy: number) => [{ ...span(computeCounters(use({ gpuBusyShare: busy }))), id: "1:1" }];
    const summary = summarizeComputeUse([...workflowAttempts(repeat(0.2)), ...workflowAttempts(repeat(0.8))]);
    expect(summary.device).toEqual({ gpu: 2, cpu: 0 });
    // Nearest-rank p50 of [0.2, 0.8] is the lower sample.
    expect(summary.fields.gpuBusyShare).toEqual({ p50: 0.2, samples: 2 });
    // Deduplicated as one pool, the colliding id drops a repeat: the per-repeat deduplication is what counts both.
    expect(summarizeComputeUse(workflowAttempts([...repeat(0.2), ...repeat(0.8)])).device).toEqual({ gpu: 1, cpu: 0 });
  });

  it("regression: offloaded layers above the total read unmeasured, the total still counts", () => {
    const summary = summarizeComputeUse([span({ computeLayersOffloaded: 40, computeLayersTotal: 32 }), span({ computeLayersOffloaded: 8, computeLayersTotal: 32 })]);
    expect(summary.fields.layersOffloaded).toEqual({ p50: 8, samples: 1 });
    expect(summary.fields.layersTotal).toEqual({ p50: 32, samples: 2 });
  });

  it("readComputeNumber: share bounds are inclusive, anything non-finite, fractional layers and negatives are null", () => {
    expect(readComputeNumber("gpuBusyShare", 0)).toBe(0);
    expect(readComputeNumber("gpuBusyShare", 1)).toBe(1);
    expect(readComputeNumber("gpuBusyShare", 1.0001)).toBeNull();
    expect(readComputeNumber("gpuBusyShare", Number.NaN)).toBeNull();
    expect(readComputeNumber("gpuBusyShare", Number.POSITIVE_INFINITY)).toBeNull();
    expect(readComputeNumber("peakRamBytes", Number.POSITIVE_INFINITY)).toBeNull();
    expect(readComputeNumber("peakRamBytes", Number.NaN)).toBeNull();
    expect(readComputeNumber("peakRamBytes", -1)).toBeNull();
    expect(readComputeNumber("peakRamBytes", 0)).toBe(0);
    expect(readComputeNumber("layersTotal", 2.5)).toBeNull();
    expect(readComputeNumber("layersTotal", -1)).toBeNull();
    expect(readComputeNumber("layersTotal", "3")).toBeNull();
  });

  it("regression: a persisted counter that breaks the write-side rules reads unmeasured for that field", () => {
    const summary = summarizeComputeUse([
      span({ [COMPUTE_ON_GPU_COUNTER]: 1, computeGpuBusyShare: 7, computePeakVramBytes: -5, computeLayersTotal: 28, computeDecodeTokensPerSec: -1 }),
    ]);
    expect(summary.fields.gpuBusyShare).toBe("unmeasured");
    expect(summary.fields.peakVramBytes).toBe("unmeasured");
    expect(summary.fields.decodeTokensPerSec).toBe("unmeasured");
    expect(summary.fields.layersTotal).toEqual({ p50: 28, samples: 1 });
  });

  it("regression: computeOnGpu counts only 0 or 1", () => {
    const summary = summarizeComputeUse([span({ [COMPUTE_ON_GPU_COUNTER]: 2 }), span({ [COMPUTE_ON_GPU_COUNTER]: -1 })]);
    expect(summary.device).toBe("unmeasured");
  });

  it("takes any iterable in one pass (a generator is read once)", () => {
    let yielded = 0;
    function* spans(): Generator<WorkflowMetric> {
      for (let i = 0; i < 3; i += 1) { yielded += 1; yield span(computeCounters(use({ gpuBusyMs: i * 10 }))); }
    }
    expect(summarizeComputeUse(spans()).fields.gpuBusyMs).toEqual({ p50: 10, samples: 3 });
    expect(yielded).toBe(3);
  });
});
