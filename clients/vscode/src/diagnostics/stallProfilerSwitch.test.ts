import { describe, expect, it, vi } from "vitest";
import type { StallProfiler } from "./stallProfiler";
import { createStallProfilerSwitch } from "./stallProfilerSwitch";

const fakeProfiler = (): StallProfiler & { disposed: () => boolean } => {
  let disposed = false;
  return { rotate: async () => undefined, capture: async () => ({ top: ["f 1ms"] }), dispose: () => { disposed = true; }, disposed: () => disposed };
};
const flush = (): Promise<void> => new Promise((resolve) => setImmediate(resolve));

describe("stall profiler switch", () => {
  it("regression: turning the setting off stops the running profiler and turning it on starts a new one", async () => {
    let on = true;
    const made: Array<ReturnType<typeof fakeProfiler>> = [];
    const sw = createStallProfilerSwitch({ enabled: () => on, start: async () => { const p = fakeProfiler(); made.push(p); return p; }, onUnavailable: vi.fn() });
    sw.sync();
    await flush();
    expect(made).toHaveLength(1);
    expect(await sw.profiler.capture(2500)).toEqual({ top: ["f 1ms"] });

    on = false;
    sw.sync();
    expect(made[0]!.disposed()).toBe(true);
    await expect(sw.profiler.capture(2500)).rejects.toThrow(/turned off/);

    on = true;
    sw.sync();
    await flush();
    expect(made).toHaveLength(2);
    expect(made[1]!.disposed()).toBe(false);
    sw.dispose();
    expect(made[1]!.disposed()).toBe(true);
  });

  it("does not start a second profiler while one runs or is starting", async () => {
    const start = vi.fn(async () => fakeProfiler());
    const sw = createStallProfilerSwitch({ enabled: () => true, start, onUnavailable: vi.fn() });
    sw.sync();
    sw.sync();
    await flush();
    sw.sync();
    expect(start).toHaveBeenCalledTimes(1);
    sw.dispose();
  });

  it("regression: a profiler that finishes starting after the setting went off is stopped, not kept", async () => {
    let on = true;
    let release!: (p: StallProfiler) => void;
    const sw = createStallProfilerSwitch({ enabled: () => on, start: () => new Promise<StallProfiler>((resolve) => { release = resolve; }), onUnavailable: vi.fn() });
    sw.sync();
    on = false;
    sw.sync();
    const late = fakeProfiler();
    release(late);
    await flush();
    expect(late.disposed()).toBe(true);
    await expect(sw.profiler.capture(2500)).rejects.toThrow();
  });

  it("a profiler that cannot start is REPORTED and the monitor's capture rejects", async () => {
    const onUnavailable = vi.fn();
    const sw = createStallProfilerSwitch({ enabled: () => true, start: async () => { throw new Error("no inspector"); }, onUnavailable });
    sw.sync();
    await flush();
    expect(onUnavailable).toHaveBeenCalledTimes(1);
    await expect(sw.profiler.capture(2500)).rejects.toThrow(/not running/);
  });
});
