import { describe, expect, it } from "vitest";
import { formatMissingRequirements } from "./requirements.js";

const NONE = { bins: [], anyBins: [], env: [], config: [], os: [] };

describe("formatMissingRequirements", () => {
  it("lists every unmet kind in a fixed order", () => {
    expect(
      formatMissingRequirements({
        os: ["darwin"],
        config: ["a.b"],
        env: ["TOKEN"],
        anyBins: ["rg", "grep"],
        bins: ["git", "gh"],
      }),
    ).toBe("bins: git, gh; anyBins: rg, grep; env: TOKEN; config: a.b; os: darwin");
  });

  it("leaves out met kinds", () => {
    expect(formatMissingRequirements({ ...NONE, env: ["TOKEN"] })).toBe("env: TOKEN");
    expect(formatMissingRequirements(NONE)).toBe("");
  });
});
