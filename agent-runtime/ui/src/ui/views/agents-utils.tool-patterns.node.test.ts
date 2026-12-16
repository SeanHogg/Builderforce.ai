import { describe, expect, it } from "vitest";
import { isAllowedByPolicy, matchesList } from "./agents-utils.ts";

describe("tool policy patterns (THE runtime glob compiler)", () => {
  it("regression: a dot in a pattern is a literal dot, as the runtime reads it, not any character", () => {
    expect(matchesList("mcp.search", ["mcp.*"])).toBe(true);
    expect(matchesList("mcpxsearch", ["mcp.*"])).toBe(false);
  });

  it("regression: wildcards, exact names and the apply_patch-under-exec rule are unchanged", () => {
    expect(matchesList("anything", ["*"])).toBe(true);
    expect(matchesList("apply_patch", ["exec"])).toBe(true);
    expect(matchesList("anything", [])).toBe(false);
    expect(isAllowedByPolicy("mcp.search", { deny: ["mcp.*"] })).toBe(false);
    expect(isAllowedByPolicy("mcp.search", {})).toBe(true);
  });
});
