/**
 * `parseComputeUse` — the ONE parser of an on-device request's compute use (`usage.compute`). Null / absent means NOT MEASURED,
 * never 0: each field is validated on its own, a non-finite number is dropped, the busy share is clamped, and nothing is invented.
 */
import { describe, expect, it } from "vitest";
import { COMPUTE_NUMERIC_FIELDS, computeUseOfUsage, parseComputeUse, type ComputeUse } from "../../src/index.js";

const FULL = {
  device: "gpu", adapter: "NVIDIA RTX 4090", gpuBusyMs: 820, gpuBusyShare: 0.82, layersOffloaded: 32, layersTotal: 32,
  peakVramBytes: 6_442_450_944, peakRamBytes: 1_073_741_824, prefillTokensPerSec: 1450.5, decodeTokensPerSec: 88.25,
} as const;

const NONE: ComputeUse = {
  device: null, adapter: null, gpuBusyMs: null, gpuBusyShare: null, layersOffloaded: null, layersTotal: null,
  peakVramBytes: null, peakRamBytes: null, prefillTokensPerSec: null, decodeTokensPerSec: null,
};

describe("parseComputeUse", () => {
  it("keeps a full, valid object as it is", () => {
    expect(parseComputeUse(FULL)).toEqual(FULL);
  });

  it("reads a CPU request with nothing offloaded (0 is a measurement there, not a gap)", () => {
    const cpu = { ...FULL, device: "cpu", adapter: null, gpuBusyMs: null, gpuBusyShare: null, layersOffloaded: 0, peakVramBytes: null };
    expect(parseComputeUse(cpu)).toEqual({ ...cpu });
  });

  const fields = Object.keys(FULL) as (keyof typeof FULL)[];
  for (const field of fields) {
    it(`reads ${field} ABSENT as null and keeps every other field`, () => {
      const { [field]: _gone, ...rest } = FULL;
      expect(parseComputeUse(rest)).toEqual({ ...FULL, [field]: null });
    });
    it(`reads ${field} NULL as null and keeps every other field`, () => {
      expect(parseComputeUse({ ...FULL, [field]: null })).toEqual({ ...FULL, [field]: null });
    });
  }

  it("clamps the GPU busy share to [0, 1]", () => {
    expect(parseComputeUse({ ...FULL, gpuBusyShare: 1.7 })?.gpuBusyShare).toBe(1);
    expect(parseComputeUse({ ...FULL, gpuBusyShare: -0.2 })?.gpuBusyShare).toBe(0);
  });

  it("drops non-finite numbers to null (never 0, never Infinity)", () => {
    for (const bad of [Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY]) {
      const parsed = parseComputeUse({ ...FULL, gpuBusyShare: bad, gpuBusyMs: bad, peakVramBytes: bad, decodeTokensPerSec: bad, layersTotal: bad });
      expect(parsed).toMatchObject({ gpuBusyShare: null, gpuBusyMs: null, peakVramBytes: null, decodeTokensPerSec: null, layersTotal: null });
    }
  });

  it("drops a wrong type, a negative amount or a fractional layer count to null", () => {
    const parsed = parseComputeUse({ ...FULL, device: "npu", adapter: 42, gpuBusyMs: "820", peakRamBytes: -1, layersOffloaded: 1.5 });
    expect(parsed).toMatchObject({ device: null, adapter: null, gpuBusyMs: null, peakRamBytes: null, layersOffloaded: null });
    expect(parsed?.decodeTokensPerSec).toBe(FULL.decodeTokensPerSec);
  });

  it("drops more offloaded layers than the model has, keeping the total", () => {
    expect(parseComputeUse({ ...FULL, layersOffloaded: 40, layersTotal: 32 })).toMatchObject({ layersOffloaded: null, layersTotal: 32 });
  });

  it("drops an empty or over-long adapter name", () => {
    expect(parseComputeUse({ ...FULL, adapter: "   " })?.adapter).toBeNull();
    expect(parseComputeUse({ ...FULL, adapter: "x".repeat(201) })?.adapter).toBeNull();
  });

  it("is undefined for garbage input", () => {
    for (const garbage of [undefined, null, 0, 1, "gpu", true, [], [FULL], () => FULL]) expect(parseComputeUse(garbage)).toBeUndefined();
  });

  it("is undefined for an object that measured nothing (every field absent, null or invalid)", () => {
    expect(parseComputeUse({})).toBeUndefined();
    expect(parseComputeUse(NONE)).toBeUndefined();
    expect(parseComputeUse({ device: "tpu", gpuBusyMs: Number.NaN, unknown: 5 })).toBeUndefined();
  });

  it("names every numeric field of the contract once", () => {
    expect([...COMPUTE_NUMERIC_FIELDS].sort()).toEqual(fields.filter((f) => f !== "device" && f !== "adapter").sort());
  });
});

describe("computeUseOfUsage", () => {
  it("reads `usage.compute` and nothing else", () => {
    expect(computeUseOfUsage({ prompt_tokens: 10, compute: FULL })).toEqual(FULL);
    expect(computeUseOfUsage({ prompt_tokens: 10 })).toBeUndefined();
    expect(computeUseOfUsage(undefined)).toBeUndefined();
    expect(computeUseOfUsage("usage")).toBeUndefined();
  });
});
