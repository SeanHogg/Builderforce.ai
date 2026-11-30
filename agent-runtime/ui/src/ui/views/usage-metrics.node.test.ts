import { describe, expect, it } from "vitest";
import { CHARS_PER_TOKEN as TOOL_RESULT_CHARS_PER_TOKEN } from "@builderforce/tool-output-policy";
import { charsToTokens } from "./usage-metrics.ts";

describe("charsToTokens", () => {
  it("regression: derives from the one chars-per-token constant (tool-output-policy), not a local copy", () => {
    expect(charsToTokens(TOOL_RESULT_CHARS_PER_TOKEN * 10)).toBe(10);
  });

  it("rounds to the nearest token", () => {
    expect(charsToTokens(0)).toBe(0);
    expect(charsToTokens(TOOL_RESULT_CHARS_PER_TOKEN + 1)).toBe(1);
  });
});
