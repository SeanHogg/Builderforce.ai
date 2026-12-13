import { describe, expect, it, vi } from "vitest";
import { idleGrowthBytes, startHeapPeakSampler } from "./heapPeakSampler";

describe("idleGrowthBytes", () => {
  it("compares the lowest reading of the last window with the lowest of the first, so a garbage spike is not growth", () => {
    const flat = [...Array(20).fill(100), 900, ...Array(19).fill(100), ...Array(20).fill(100)];
    expect(idleGrowthBytes(flat, 20)).toBe(0);
  });

  it("reports a real climb", () => {
    const climbing = Array.from({ length: 100 }, (_, i) => 1000 + i * 10);
    expect(idleGrowthBytes(climbing, 20)).toBe(800);
  });

  it("falls back to last minus first for a short run and never goes negative", () => {
    expect(idleGrowthBytes([5, 9], 20)).toBe(4);
    expect(idleGrowthBytes([9, 5], 20)).toBe(0);
    expect(idleGrowthBytes([], 20)).toBe(0);
  });
});

function fakeTimer() {
  let tick: (() => void) | undefined;
  return {
    setTimer: (fn: () => void) => { tick = fn; return "handle"; },
    clearTimer: vi.fn(),
    fire: () => tick?.(),
  };
}

describe("startHeapPeakSampler", () => {
  it("reads once at start, keeps the peak across ticks and reports the latest reading", () => {
    const readings = [100, 900, 300];
    const timer = fakeTimer();
    const sampler = startHeapPeakSampler(250, { read: () => readings.shift() ?? 0, setTimer: timer.setTimer, clearTimer: timer.clearTimer });
    expect(sampler.peakBytes()).toBe(100);
    timer.fire();
    timer.fire();
    expect(sampler.peakBytes()).toBe(900);
    expect(sampler.lastBytes()).toBe(300);
  });

  it("sample() folds a boundary reading in, and stop() clears the timer it started", () => {
    const timer = fakeTimer();
    let now = 5;
    const sampler = startHeapPeakSampler(250, { read: () => now, setTimer: timer.setTimer, clearTimer: timer.clearTimer });
    now = 50;
    expect(sampler.sample()).toBe(50);
    sampler.stop();
    expect(timer.clearTimer).toHaveBeenCalledWith("handle");
  });
});

describe("regression: the gate sees a heap spike that is gone by the next tick", () => {
  it("regression: the peak survives a drop back to a low reading", () => {
    const readings = [10, 1900, 20];
    const timer = fakeTimer();
    const sampler = startHeapPeakSampler(250, { read: () => readings.shift() ?? 0, setTimer: timer.setTimer, clearTimer: timer.clearTimer });
    timer.fire();
    timer.fire();
    expect(sampler.peakBytes()).toBe(1900);
    expect(sampler.lastBytes()).toBe(20);
  });
});
