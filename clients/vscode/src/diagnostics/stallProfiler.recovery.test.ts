import { mkdtemp, readdir, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
// `join` builds the temp folder below.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MAX_PROFILE_NODES, MAX_PROFILE_SAMPLES } from "./cpuProfileFile";
import { PROFILE_EXTENSION, RESTART_BACKOFF_MS, startStallProfiler, type ProfilerSession } from "./stallProfiler";

const PROFILE = {
  nodes: [{ id: 1, callFrame: { functionName: "(root)", url: "", lineNumber: -1 } }, { id: 2, callFrame: { functionName: "bigParse", url: "file:///x.js", lineNumber: 41 } }],
  samples: [2, 2, 2],
  timeDeltas: [4000, 4000, 4000],
};

let dir: string;
beforeEach(async () => { dir = await mkdtemp(join(tmpdir(), "stall-recover-")); });
afterEach(async () => { await rm(dir, { recursive: true, force: true }); });

/** A session whose `Profiler.start` can be made to fail after the first (initial) start. */
function flakySession(profile: object = PROFILE) {
  const state = { failStart: false, starts: 0 };
  const session: ProfilerSession = {
    post: async (method) => {
      if (method === "Profiler.start") { state.starts++; if (state.failStart) throw new Error("start refused"); }
      return method === "Profiler.stop" ? { profile } : {};
    },
    disconnect: () => undefined,
  };
  return { session, state };
}

describe("stall profiler recovery", () => {
  it("regression: a failed restart after stop is reported ONCE, retried only after the backoff, and the profiler comes back", async () => {
    const { session, state } = flakySession();
    let clock = 1_000_000;
    const onError = vi.fn();
    const profiler = await startStallProfiler({ session, dir, now: () => clock, onError, windowMs: 0 });

    state.failStart = true;
    await profiler.rotate();
    expect(onError).toHaveBeenCalledTimes(1);
    expect(String(onError.mock.calls[0]![0])).toContain("start refused");
    const afterFirst = state.starts;

    await profiler.rotate(); // inside the backoff: no new attempt, no new report
    expect(state.starts).toBe(afterFirst);
    expect(onError).toHaveBeenCalledTimes(1);

    clock += RESTART_BACKOFF_MS + 1;
    await profiler.rotate(); // backoff passed, still failing: one attempt, still reported once
    expect(state.starts).toBe(afterFirst + 1);
    expect(onError).toHaveBeenCalledTimes(1);

    state.failStart = false;
    clock += RESTART_BACKOFF_MS * 2 + 1; // the backoff doubled
    await profiler.rotate();
    clock += 1;
    const capture = await profiler.capture(2500); // profiling again
    expect(capture.top[0]).toContain("bigParse");
    profiler.dispose();
  });

  it("regression: while the profiler is down capture rejects instead of returning an empty summary", async () => {
    const { session, state } = flakySession();
    const profiler = await startStallProfiler({ session, dir, now: () => 5, onError: () => undefined, windowMs: 0 });
    state.failStart = true;
    await profiler.rotate();
    await expect(profiler.capture(2500)).rejects.toThrow(/not running/);
    profiler.dispose();
  });

  it("a recovered outage is reported again if it recurs", async () => {
    const { session, state } = flakySession();
    let clock = 1;
    const onError = vi.fn();
    const profiler = await startStallProfiler({ session, dir, now: () => clock, onError, windowMs: 0 });
    state.failStart = true;
    await profiler.rotate();
    state.failStart = false;
    clock += 10 * RESTART_BACKOFF_MS;
    await profiler.rotate();
    state.failStart = true;
    await profiler.rotate();
    expect(onError).toHaveBeenCalledTimes(2);
    profiler.dispose();
  });
});

describe("stall capture cost", () => {
  it("regression: capture writes the file asynchronously and still returns it, summarised from memory", async () => {
    const { session } = flakySession();
    const profiler = await startStallProfiler({ session, dir, now: () => 7, onError: () => undefined, windowMs: 0 });
    const stringify = vi.spyOn(JSON, "stringify");
    const { file, top } = await profiler.capture(2500);
    // No single stringify of the whole profile: every call is of a slice or of the small head, never of an object holding `nodes`.
    expect(stringify.mock.calls.every(([value]) => !(value && typeof value === "object" && "nodes" in (value as object)))).toBe(true);
    stringify.mockRestore();
    expect(top[0]).toContain("bigParse");
    expect(JSON.parse(await readFile(file!, "utf8")).samples).toEqual(PROFILE.samples);
    profiler.dispose();
  });

  it("regression: a profile with more samples than the bound is saved with only the newest samples", async () => {
    const samples = Array.from({ length: MAX_PROFILE_SAMPLES + 10 }, () => 2);
    const { session } = flakySession({ ...PROFILE, samples, timeDeltas: samples.map(() => 1000) });
    const profiler = await startStallProfiler({ session, dir, now: () => 7, onError: () => undefined, windowMs: 0 });
    const { file } = await profiler.capture(2500);
    expect(JSON.parse(await readFile(file!, "utf8")).samples).toHaveLength(MAX_PROFILE_SAMPLES);
    profiler.dispose();
  });

  it("regression: a profile whose node table is too large is summarised but not written, and says why", async () => {
    const nodes = Array.from({ length: MAX_PROFILE_NODES + 1 }, (_, i) => ({ id: i + 1, callFrame: { functionName: i === 1 ? "bigParse" : `f${i}`, url: "", lineNumber: 0 } }));
    const { session } = flakySession({ nodes, samples: [2], timeDeltas: [1000] });
    const profiler = await startStallProfiler({ session, dir, now: () => 7, onError: () => undefined, windowMs: 0 });
    const capture = await profiler.capture(2500);
    expect(capture.file).toBeUndefined();
    expect(capture.writeError).toMatch(/too large/);
    expect(capture.top[0]).toContain("bigParse");
    expect((await readdir(dir)).filter((n) => n.endsWith(PROFILE_EXTENSION))).toEqual([]);
    profiler.dispose();
  });
});
