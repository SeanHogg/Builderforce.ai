import { describe, expect, it } from "vitest";
import type { LagHistogram } from "../knowledge/review/reviewHostLag";
import { startStallMonitor } from "./stallMonitor";

const fakeLag = (ms: number) => {
  const sampler = (): LagHistogram => ({
    enable: () => true, disable: () => true, reset: () => undefined,
    get max() { return ms * 1e6; }, get mean() { return 0; }, percentile: () => ms * 1e6,
  });
  return sampler;
};

describe("stall monitor sample() returns a Promise", () => {
  it("regression: the profiled path resolves only after the profile summary is on the logged line and recorded", async () => {
    const lines: string[] = [];
    const recorded: unknown[] = [];
    const monitor = startStallMonitor({
      log: (l) => lines.push(l), lagSampler: fakeLag(4000), record: (s) => recorded.push(s), now: () => 0,
      profiler: { capture: () => new Promise((resolve) => setTimeout(() => resolve({ top: ["slow (u:1) 90ms"], file: "/d/p.cpuprofile" }), 5)) },
    });
    const done = monitor.sample();
    expect(done).toBeInstanceOf(Promise);
    expect(lines).toEqual([]); // not logged until the profile is summarised
    await done;
    expect(lines).toHaveLength(1);
    expect(lines[0]).toContain("top self-time: slow (u:1) 90ms");
    expect(lines[0]).toContain("profile=/d/p.cpuprofile");
    expect(recorded).toEqual([{ at: "1970-01-01T00:00:00.000Z", maxMs: 4000, top: ["slow (u:1) 90ms"], file: "/d/p.cpuprofile" }]);
    monitor.dispose();
  });

  it("regression: the unprofiled path (below the profile threshold, or no profiler) is a Promise that has already logged", async () => {
    const lines: string[] = [];
    const below = startStallMonitor({ log: (l) => lines.push(l), lagSampler: fakeLag(1500), profiler: { capture: () => Promise.reject(new Error("must not be called")) } });
    const first = below.sample();
    expect(first).toBeInstanceOf(Promise);
    expect(lines).toHaveLength(1); // logged synchronously, before the promise is awaited
    await first;
    below.dispose();

    const none = startStallMonitor({ log: (l) => lines.push(l), lagSampler: fakeLag(5000) });
    const second = none.sample();
    expect(second).toBeInstanceOf(Promise);
    await second;
    expect(lines).toHaveLength(2);
    expect(lines[1]).not.toContain("top self-time");
    none.dispose();
  });

  it("no stall: sample() still resolves, with nothing logged", async () => {
    const lines: string[] = [];
    const monitor = startStallMonitor({ log: (l) => lines.push(l), lagSampler: fakeLag(10) });
    await expect(monitor.sample()).resolves.toBeUndefined();
    expect(lines).toEqual([]);
    monitor.dispose();
  });
});
