import { describe, expect, it } from "vitest";
import { sameChildModel } from "../../src/policy/subagents/childModels.js";

describe("sameChildModel", () => {
  it("regression: by default every child runs on its owner's model (production is unchanged)", () => {
    const owner = { name: "owner" };
    expect([0, 1, 4].map((n) => sameChildModel(n, owner))).toEqual([owner, owner, owner]);
    expect(sameChildModel(4, owner)).toBe(owner);
  });
});
