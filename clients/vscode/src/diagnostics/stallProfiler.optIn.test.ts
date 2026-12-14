import { readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { MIN_CAPTURE_INTERVAL_MS, startStallProfiler, type ProfilerSession } from "./stallProfiler";

function fakeSession(): ProfilerSession & { posts: string[] } {
  const posts: string[] = [];
  return {
    posts,
    post: (method) => { posts.push(method); return Promise.resolve(method === "Profiler.stop" ? { profile: { nodes: [], samples: [], timeDeltas: [] } } : {}); },
    disconnect: () => undefined,
  };
}

describe("stall profiler is opt-in and rate-limited", () => {
  it("regression: builderforce.diagnostics.stallProfiler defaults to off (its Profiler.stop serialised ~3 s on the host loop)", () => {
    const manifest = JSON.parse(readFileSync(join(__dirname, "../../package.json"), "utf8")) as {
      contributes: { configuration: { properties: Record<string, { default?: unknown }> } | Array<{ properties: Record<string, { default?: unknown }> }> };
    };
    const config = manifest.contributes.configuration;
    const properties = Array.isArray(config) ? Object.assign({}, ...config.map((c) => c.properties)) as Record<string, { default?: unknown }> : config.properties;
    expect(properties["builderforce.diagnostics.stallProfiler"]?.default).toBe(false);
  });

  it("regression: a second capture inside the minimum interval is rejected without touching the profiler", async () => {
    let clock = 1_000_000;
    const session = fakeSession();
    const profiler = await startStallProfiler({ session, dir: join(tmpdir(), "bf-stall-optin-test"), now: () => clock, onError: () => undefined, windowMs: 0, minCaptureIntervalMs: MIN_CAPTURE_INTERVAL_MS });
    await profiler.capture(2000);
    const stops = session.posts.filter((p) => p === "Profiler.stop").length;
    clock += 1000;
    await expect(profiler.capture(2000)).rejects.toThrow(/rate-limited/);
    expect(session.posts.filter((p) => p === "Profiler.stop").length).toBe(stops);
    clock += MIN_CAPTURE_INTERVAL_MS;
    await expect(profiler.capture(2000)).resolves.toBeDefined();
    profiler.dispose();
  });
});
