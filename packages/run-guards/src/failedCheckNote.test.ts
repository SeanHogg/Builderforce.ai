import { describe, expect, it } from "vitest";
import { failedCheckNote } from "./failedCheckNote.js";

describe("failedCheckNote", () => {
  it("names the check and lists each finding", () => {
    expect(failedCheckNote("tsc, exit 2", ["a.ts:1: bad", "b.ts:2: worse"])).toBe(
      "Post-edit check FAILED (tsc, exit 2) — fix this before building on it:\n- a.ts:1: bad\n- b.ts:2: worse",
    );
  });

  it("caps the list at five and counts the rest", () => {
    const note = failedCheckNote("lint", ["1", "2", "3", "4", "5", "6", "7"]);
    expect(note).toContain("- 5");
    expect(note).not.toContain("- 6");
    expect(note.endsWith("\n- …and 2 more")).toBe(true);
  });

  it("regression: exactly five findings add no tail", () => {
    expect(failedCheckNote("lint", ["1", "2", "3", "4", "5"])).not.toContain("more");
  });
});
