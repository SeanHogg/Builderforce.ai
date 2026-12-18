/** A tenant model's directives ahead of a run's system prompt: the one rule the cloud and on-prem runs share (DEFER-G033). */
import { describe, expect, it } from "vitest";
import { withModelDirectives } from "../../src/index.js";

describe("withModelDirectives", () => {
  it("puts the directives first, a blank line before the system prompt", () => {
    expect(withModelDirectives("You are the coder.", "Answer in French.")).toBe("Answer in French.\n\nYou are the coder.");
  });

  it("leaves the system prompt unchanged when there are no directives", () => {
    expect(withModelDirectives("You are the coder.", undefined)).toBe("You are the coder.");
    expect(withModelDirectives("You are the coder.", null)).toBe("You are the coder.");
    expect(withModelDirectives("You are the coder.", "")).toBe("You are the coder.");
  });
});
