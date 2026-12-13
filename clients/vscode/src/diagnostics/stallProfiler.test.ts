import { mkdtemp, readdir, readFile, rm, utimes, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { LagHistogram } from "../knowledge/review/reviewHostLag";
import { startStallMonitor } from "../run/stallMonitor";
import { PROFILE_EXTENSION, PROFILE_PREFIX, PROFILES_KEPT, startStallProfiler, type ProfilerSession } from "./stallProfiler";
import { recentStalls, recentStallsLine, recordStall, resetStallHistory, STALLS_REMEMBERED } from "./stallHistory";
import { hostHeapLine } from "./hostHeapLine";

const PROFILE = {
  nodes: [{ id: 1, callFrame: { functionName: "(root)", url: "", lineNumber: -1 } }, { id: 2, callFrame: { functionName: "bigParse", url: "file:///x.js", lineNumber: 41 } }],
  samples: [2, 2, 2],
  timeDeltas: [4000, 4000, 4000],
};

/** A fake inspector session: records calls, answers Profiler.stop with the profile. */
function fakeSession(): ProfilerSession & { calls: string[] } {
  const calls: string[] = [];
  return {
    calls,
    post: async (method) => { calls.push(method); return method === "Profiler.stop" ? { profile: PROFILE } : {}; },
    disconnect: () => { calls.push("disconnect"); },
  };
}

let dir: string;
beforeEach(async () => { dir = await mkdtemp(join(tmpdir(), "stall-prof-")); resetStallHistory(); });
afterEach(async () => { await rm(dir, { recursive: true, force: true }); });

describe("stall profile retention", () => {
  it("keeps the newest PROFILES_KEPT files and deletes older ones", async () => {
    const session = fakeSession();
    let clock = Date.parse("2026-12-13T10:00:00Z");
    const profiler = await startStallProfiler({ session, dir, now: () => clock, onError: (e) => { throw e; }, windowMs: 0 });
    for (let i = 0; i < PROFILES_KEPT + 2; i++) {
      clock += 60_000;
      const { file } = await profiler.capture(2500);
      await utimes(file!, new Date(clock), new Date(clock)); // distinct mtimes: retention orders by modified time
    }
    const names = (await readdir(dir)).filter((n) => n.startsWith(PROFILE_PREFIX) && n.endsWith(PROFILE_EXTENSION));
    expect(names).toHaveLength(PROFILES_KEPT);
    profiler.dispose();
  });

  it("leaves other files in the folder alone", async () => {
    await writeFile(join(dir, "notes.txt"), "keep");
    const profiler = await startStallProfiler({ session: fakeSession(), dir, onError: () => undefined, windowMs: 0 });
    await profiler.capture(2500);
    expect(await readdir(dir)).toContain("notes.txt");
    profiler.dispose();
  });
});

describe("stall monitor + profiler", () => {
  const fakeLag = () => {
    let max = 0;
    const sampler = (): LagHistogram => ({
      enable: () => true, disable: () => true, reset: () => undefined,
      get max() { return max; }, get mean() { return 0; }, percentile: () => max,
    });
    return { sampler, set: (ms: number) => { max = ms * 1e6; } };
  };

  it("regression: a stall above the threshold saves a profile and logs its top functions", async () => {
    const lag = fakeLag();
    const lines: string[] = [];
    const session = fakeSession();
    const clock = Date.parse("2026-12-13T10:00:00Z");
    const profiler = await startStallProfiler({ session, dir, now: () => clock, onError: () => undefined, windowMs: 0 });
    const monitor = startStallMonitor({ log: (l) => lines.push(l), lagSampler: lag.sampler, profiler, record: recordStall, now: () => clock });

    lag.set(13732);
    await monitor.sample();

    expect(session.calls).toEqual(expect.arrayContaining(["Profiler.enable", "Profiler.setSamplingInterval", "Profiler.start", "Profiler.stop"]));
    expect(lines).toHaveLength(1);
    expect(lines[0]).toMatch(/extension host stalled: 13732ms block/);
    expect(lines[0]).toContain("top self-time: bigParse (file:///x.js:42) 12ms");
    const saved = (await readdir(dir)).filter((n) => n.endsWith(PROFILE_EXTENSION));
    expect(saved).toHaveLength(1);
    expect(JSON.parse(await readFile(join(dir, saved[0]!), "utf8")).samples).toEqual(PROFILE.samples);
    expect(lines[0]).toContain(`profile=${join(dir, saved[0]!)}`);
    // Copy diagnostics carries the same summary.
    expect(recentStalls()[0]).toMatchObject({ maxMs: 13732, top: ["bigParse (file:///x.js:42) 12ms"] });
    const heap = await hostHeapLine("/s", { stats: () => ({ used_heap_size: 1, heap_size_limit: 2 }), largest: () => [], newest: async () => undefined });
    expect(heap).toContain("1 recent host stall: 13732ms@2026-12-13T10:00:00.000Z top: bigParse (file:///x.js:42) 12ms");
    monitor.dispose();
    profiler.dispose();
  });

  it("a stall below the profile threshold is logged and recorded without a profile", async () => {
    const lag = fakeLag();
    const lines: string[] = [];
    const session = fakeSession();
    const profiler = await startStallProfiler({ session, dir, onError: () => undefined, windowMs: 0 });
    const monitor = startStallMonitor({ log: (l) => lines.push(l), lagSampler: lag.sampler, profiler, record: recordStall });
    lag.set(1500);
    await monitor.sample();
    expect(lines).toHaveLength(1);
    expect(lines[0]).not.toContain("top self-time");
    expect(session.calls).not.toContain("Profiler.stop");
    expect(await readdir(dir)).toEqual([]);
    expect(recentStalls()[0]).toMatchObject({ maxMs: 1500, top: [] });
    monitor.dispose();
    profiler.dispose();
  });

  it("a profiler that fails is reported on the stall line, never skipped", async () => {
    const lag = fakeLag();
    const lines: string[] = [];
    const monitor = startStallMonitor({ log: (l) => lines.push(l), lagSampler: lag.sampler, profiler: { capture: () => Promise.reject(new Error("inspector gone")) } });
    lag.set(5000);
    await monitor.sample();
    expect(lines[0]).toContain("profile unavailable: inspector gone");
    monitor.dispose();
  });
});

describe("stall history", () => {
  it("remembers the newest STALLS_REMEMBERED, newest first, and renders nothing when empty", () => {
    expect(recentStallsLine()).toBe("");
    for (let i = 1; i <= STALLS_REMEMBERED + 2; i++) recordStall({ at: `t${i}`, maxMs: i * 1000, top: [] });
    expect(recentStalls()).toHaveLength(STALLS_REMEMBERED);
    expect(recentStalls()[0]!.maxMs).toBe((STALLS_REMEMBERED + 2) * 1000);
    expect(recentStallsLine()).toContain("(no profile)");
  });
});
