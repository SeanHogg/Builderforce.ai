import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { boundProfile, MAX_PROFILE_NODES, MAX_PROFILE_SAMPLES, profileTooLarge, writeProfileFile } from "./cpuProfileFile";

let dir: string;
beforeEach(async () => { dir = await mkdtemp(join(tmpdir(), "cpu-file-")); });
afterEach(async () => { await rm(dir, { recursive: true, force: true }); });

describe("boundProfile", () => {
  it("returns the same profile when within bounds", () => {
    const profile = { nodes: [], samples: [1, 2], timeDeltas: [1, 1] };
    expect(boundProfile(profile)).toBe(profile);
  });

  it("keeps only the newest samples, with their time deltas", () => {
    const samples = Array.from({ length: MAX_PROFILE_SAMPLES + 5 }, (_, i) => i);
    const bounded = boundProfile({ nodes: [], samples, timeDeltas: samples.map((i) => i * 2) });
    expect(bounded.samples).toHaveLength(MAX_PROFILE_SAMPLES);
    expect(bounded.samples![0]).toBe(5);
    expect(bounded.timeDeltas![0]).toBe(10);
  });
});

describe("profileTooLarge", () => {
  it("is true only past the node cap", () => {
    expect(profileTooLarge({ nodes: Array.from({ length: MAX_PROFILE_NODES }, (_, id) => ({ id, callFrame: {} })) })).toBe(false);
    expect(profileTooLarge({ nodes: Array.from({ length: MAX_PROFILE_NODES + 1 }, (_, id) => ({ id, callFrame: {} })) })).toBe(true);
    expect(profileTooLarge({})).toBe(false);
  });
});

describe("writeProfileFile", () => {
  it("writes the same JSON as JSON.stringify, other fields included, across several slices", async () => {
    const profile = {
      startTime: 10, endTime: 99,
      nodes: Array.from({ length: 2500 }, (_, id) => ({ id, callFrame: { functionName: `f${id}`, url: "", lineNumber: 0 } })),
      samples: Array.from({ length: 2500 }, (_, i) => i),
      timeDeltas: Array.from({ length: 2500 }, () => 1000),
    };
    const file = join(dir, "p.cpuprofile");
    await writeProfileFile(file, profile);
    expect(JSON.parse(await readFile(file, "utf8"))).toEqual(profile);
  });

  it("writes a profile with no other fields, and one with empty arrays, as valid JSON", async () => {
    const a = join(dir, "a.cpuprofile");
    await writeProfileFile(a, { nodes: [], samples: [], timeDeltas: [] });
    expect(JSON.parse(await readFile(a, "utf8"))).toEqual({ nodes: [], samples: [], timeDeltas: [] });
    const b = join(dir, "b.cpuprofile");
    await writeProfileFile(b, {});
    expect(JSON.parse(await readFile(b, "utf8"))).toEqual({});
  });
});
