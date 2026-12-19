import { describe, expect, it } from "vitest";
import { subagentSystemPrompt } from "./subagent.js";

/** The engineering-standards block a host hands in rides a child's standing instructions, last (D8 §2.2). */
describe("subagentSystemPrompt standards", () => {
  it("regression: a standards block is appended last, after a blank line", () => {
    const without = subagentSystemPrompt(undefined, { owner: "Ada", role: "code" });
    const withBlock = subagentSystemPrompt(undefined, { owner: "Ada", role: "code", standards: "STANDARDS-BLOCK" });
    expect(withBlock).toBe(`${without}\n\nSTANDARDS-BLOCK`);
  });

  it("regression: no standards leaves the prompt unchanged", () => {
    const base = subagentSystemPrompt(undefined, { owner: "Ada", role: "verify" });
    expect(subagentSystemPrompt(undefined, { owner: "Ada", role: "verify", standards: "" })).toBe(base);
    expect(base).not.toContain("STANDARDS-BLOCK");
  });
});
