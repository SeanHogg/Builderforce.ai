import { describe, expect, it, vi } from "vitest";
import { startHeapPeakSampler } from "./heapPeakSampler";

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
