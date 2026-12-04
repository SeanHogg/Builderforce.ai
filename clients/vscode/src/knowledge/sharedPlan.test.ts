import { describe, expect, it, vi } from "vitest";
import type { PlanDetail } from "@seanhogg/builderforce-memory/knowledge";
import { recordWalkSkipped, singleFlightPlan, walkSkippedFolders } from "./sharedPlan";

const detailOf = (tag: string): PlanDetail => ({ tag }) as unknown as PlanDetail;

/** A walk that settles only when told to. */
function gatedWalk(tag: string) {
  let release!: () => void;
  const gate = new Promise<void>((resolve) => { release = resolve; });
  const walk = vi.fn(async () => { await gate; return detailOf(tag); });
  return { walk, release };
}

describe("singleFlightPlan", () => {
  it("regression: two concurrent plans of the same root share ONE walk and the same detail", async () => {
    const first = gatedWalk("first");
    const second = gatedWalk("second");
    const a = singleFlightPlan("root-a", first.walk);
    const b = singleFlightPlan("root-a", second.walk);
    first.release();
    const [da, db] = await Promise.all([a, b]);
    expect(first.walk).toHaveBeenCalledTimes(1);
    expect(second.walk).not.toHaveBeenCalled();
    expect(db).toBe(da);
  });

  it("regression: a plan after the walk settled walks again", async () => {
    const first = gatedWalk("first");
    const a = singleFlightPlan("root-b", first.walk);
    first.release();
    await a;
    const next = vi.fn(async () => detailOf("next"));
    expect(await singleFlightPlan("root-b", next)).toEqual(detailOf("next"));
    expect(next).toHaveBeenCalledTimes(1);
  });

  it("regression: a failed walk is not kept: the caller after it walks again", async () => {
    await expect(singleFlightPlan("root-c", async () => { throw new Error("boom"); })).rejects.toThrow("boom");
    const next = vi.fn(async () => detailOf("ok"));
    await singleFlightPlan("root-c", next);
    expect(next).toHaveBeenCalledTimes(1);
  });

  it("regression: different roots never share a walk", async () => {
    const one = gatedWalk("one");
    const two = gatedWalk("two");
    const a = singleFlightPlan("root-d", one.walk);
    const b = singleFlightPlan("root-e", two.walk);
    one.release();
    two.release();
    expect(await a).toEqual(detailOf("one"));
    expect(await b).toEqual(detailOf("two"));
    expect(one.walk).toHaveBeenCalledTimes(1);
    expect(two.walk).toHaveBeenCalledTimes(1);
  });
});

describe("walkSkippedFolders", () => {
  const nested = [{ path: "pkg", reason: "nested-checkout" as const }];

  it("regression: a source that never walked reads the folders the root's latest walk skipped", () => {
    recordWalkSkipped("skip-a", nested);
    expect(walkSkippedFolders("skip-a", () => [])).toEqual(nested);
  });

  it("falls back to the source's own folders until a walk is recorded, and the latest walk replaces the earlier one", () => {
    expect(walkSkippedFolders("skip-b", () => nested)).toEqual(nested);
    recordWalkSkipped("skip-b", nested);
    recordWalkSkipped("skip-b", []);
    expect(walkSkippedFolders("skip-b", () => nested)).toEqual([]);
  });
});
