import { describe, expect, it } from "vitest";
import { truncateWithDots } from "./truncate-text.js";

describe("truncateWithDots (table cells of `cron list` and `models list`)", () => {
  it("keeps a text that fits", () => {
    expect(truncateWithDots("abcdef", 6)).toBe("abcdef");
  });

  it("cuts to the cap, dots included", () => {
    expect(truncateWithDots("abcdefgh", 6)).toBe("abc...");
  });

  it("drops the dots when the cap has no room for them", () => {
    expect(truncateWithDots("abcdef", 3)).toBe("abc");
    expect(truncateWithDots("abcdef", 0)).toBe("");
  });
});
