import { describe, expect, it } from "vitest";
import { MAX_MACHINE_FACTOR, REWARM_PASSES, TIMED_PASSES, WARMUP_PASSES, machineSampler, machineSpeed, machineWorkload, pastMachineCap } from "./machineSpeed.js";

describe("machineWorkload", () => {
  it("does the same work on every pass and in every process: one digest", () => {
    const pass = machineWorkload();
    const digest = pass();
    expect(digest).toMatch(/^[0-9a-f]{64}$/);
    expect(pass()).toBe(digest);
    expect(machineWorkload()()).toBe(digest);
  });
});

describe("machineSampler", () => {
  /** A clock that only a pass moves, by the next cost in `costs` (the last one repeats). */
  function fakePasses(costs: readonly number[]) {
    let at = 0;
    let passes = 0;
    return { now: () => at, pass: () => { at += costs[Math.min(passes, costs.length - 1)]!; passes++; }, count: () => passes };
  }

  it("does not time the warm-up, and takes the median of the timed passes", () => {
    const cold = Array.from({ length: WARMUP_PASSES }, () => 500);
    const fake = fakePasses([...cold, 12, 90, 11, 13, 12]);
    expect(machineSampler(fake.now, fake.pass)()).toBe(12);
    expect(fake.count()).toBe(WARMUP_PASSES + TIMED_PASSES);
  });

  it("warms up in full once, then only re-warms the caches", () => {
    const fake = fakePasses([10]);
    const sample = machineSampler(fake.now, fake.pass);
    sample();
    const first = fake.count();
    expect(sample()).toBe(10);
    expect(fake.count() - first).toBe(REWARM_PASSES + TIMED_PASSES);
  });
});

describe("machineSpeed", () => {
  it("is the median sample over the reference, so one paused sample does not move it", () => {
    expect(machineSpeed([12, 80, 12.5, 13, 12.5], "EPYC", 10)).toEqual({
      cpuModel: "EPYC", medianMs: 12.5, samplesMs: [12, 80, 12.5, 13, 12.5], referenceMs: 10, ratio: 1.25, factor: 1.25,
    });
  });

  it("never tightens the budgets on a fast machine", () => {
    expect(machineSpeed([5], "fast", 10)).toMatchObject({ ratio: 0.5, factor: 1 });
  });

  it("is capped, and only a machine past the cap says so", () => {
    const slow = machineSpeed([20], "slow", 10);
    expect(slow).toMatchObject({ ratio: 2, factor: MAX_MACHINE_FACTOR });
    expect(pastMachineCap(slow)).toBe(true);
    expect(pastMachineCap(machineSpeed([15], "at the cap", 10))).toBe(false);
  });

  it("without a reference the factor is 1 and no ratio is reported", () => {
    const uncalibrated = machineSpeed([20], "cpu");
    expect(uncalibrated).toEqual({ cpuModel: "cpu", medianMs: 20, samplesMs: [20], factor: 1 });
    expect(pastMachineCap(uncalibrated)).toBe(false);
    expect(pastMachineCap(undefined)).toBe(false);
  });

  it.each([0, -1, Number.NaN])("refuses a reference of %s", (reference) => {
    expect(() => machineSpeed([10], "cpu", reference)).toThrow(/machineReferenceMs must be a positive number/);
  });
});
