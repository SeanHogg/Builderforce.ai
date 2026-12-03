import { describe, expect, it } from "vitest";
import type { ReviewPlan } from "@seanhogg/builderforce-memory/knowledge";
import { onTheWirePlan, REMOVED_SAMPLE } from "./wirePlan";

const planOf = (removed: string[]): ReviewPlan => ({
  rootId: "r", files: 3, byPack: {}, unchanged: 3, changed: [], removed, skipped: [], estimatedModelCalls: 0,
});

describe("onTheWirePlan", () => {
  it("regression: thousands of stray paths go out as their count and a sample of at most 20, never the list", () => {
    const removed = Array.from({ length: 5000 }, (_, i) => `stray/file${i}.ts`);
    const wire = onTheWirePlan(planOf(removed));
    expect(wire.removedCount).toBe(5000);
    expect(wire.removed).toHaveLength(REMOVED_SAMPLE);
    expect(REMOVED_SAMPLE).toBe(20);
    expect(wire.removed).toEqual(removed.slice(0, 20));
    expect(JSON.stringify(wire).length).toBeLessThan(2_000);
  });

  it("a short list is sent whole, with its count", () => {
    const wire = onTheWirePlan(planOf(["a.ts", "b.ts"]));
    expect(wire.removed).toEqual(["a.ts", "b.ts"]);
    expect(wire.removedCount).toBe(2);
  });

  it("leaves every other field of the plan alone and does not mutate the host's plan", () => {
    const plan = planOf(Array.from({ length: 30 }, (_, i) => `p${i}`));
    const wire = onTheWirePlan(plan);
    expect(wire).toMatchObject({ rootId: "r", files: 3, unchanged: 3, changed: [], skipped: [] });
    expect(plan.removed).toHaveLength(30);
  });

  it("a plan with no list reads as zero removed", () => {
    expect(onTheWirePlan({ ...planOf([]), removed: undefined as unknown as string[] })).toMatchObject({ removed: [], removedCount: 0 });
  });
});
