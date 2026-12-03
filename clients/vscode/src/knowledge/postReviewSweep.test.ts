import { describe, expect, it, vi } from "vitest";

vi.mock("@builderforce/agent-tools/node-knowledge-store", () => ({ sweepExtracted: vi.fn(), manifestHashes: vi.fn(), vacuumSpace: vi.fn() }));
vi.mock("./folderKnowledge", () => ({ folderKnowledge: vi.fn() }));

import { registerBackgroundPreemptor } from "./indexLevels";
import { sweepAfterReview } from "./postReviewSweep";

const log = vi.fn();

describe("sweepAfterReview", () => {
  it("regression: a body an in-flight L3 job references survives, the sweep waits for the pass to be aborted and its manifest entry to land", async () => {
    // The L3 job has stored a body; its manifest entry lands only when the preempted pass finishes unwinding.
    const bodies = new Set(["body-l3"]);
    const retained = new Set<string>();
    const events: string[] = [];
    const unregister = registerBackgroundPreemptor("root-a", async () => {
      events.push("preempt");
      await new Promise((r) => setTimeout(r, 5)); // the pass unwinds
      retained.add("body-l3"); // its manifest entry lands
      events.push("l3-landed");
      return () => events.push("release");
    });
    const collect = vi.fn(async () => {
      events.push("collect");
      for (const b of [...bodies]) if (!retained.has(b)) bodies.delete(b); // the sweep: bodies named by no keep-set go
      return 0;
    });
    await sweepAfterReview({ rootId: "root-a", folderPath: "/w", log }, { collect });
    unregister();
    expect(events).toEqual(["preempt", "l3-landed", "collect", "release"]);
    expect(bodies.has("body-l3")).toBe(true);
  });

  it("a sub-folder root's review holds its workspace folder's pass too", async () => {
    const preempted = vi.fn(async () => () => undefined);
    const unregister = registerBackgroundPreemptor("root-b", preempted);
    await sweepAfterReview({ rootId: "root-b:packages/x", folderPath: "/w", log }, { collect: async () => 0 });
    unregister();
    expect(preempted).toHaveBeenCalledTimes(1);
  });

  it("releases the hold even when the sweep throws, and logs instead of rejecting", async () => {
    const release = vi.fn();
    const out = await sweepAfterReview({ rootId: "r", folderPath: "/w", log }, {
      preempt: async () => release,
      collect: async () => { throw new Error("boom"); },
    });
    expect(out).toBe(0);
    expect(release).toHaveBeenCalledTimes(1);
    expect(log).toHaveBeenCalledWith("extract cache sweep", expect.any(Error));
  });

  it("passes the folder, the listed hashes and the busy gate to the collector, without the root id", async () => {
    const collect = vi.fn(async (_d: unknown) => 4);
    const busy = () => false;
    expect(await sweepAfterReview({ rootId: "r", folderPath: "/w", listed: ["h"], busy, log }, { preempt: async () => () => undefined, collect })).toBe(4);
    expect(collect).toHaveBeenCalledWith({ folderPath: "/w", listed: ["h"], busy, log });
  });
});
