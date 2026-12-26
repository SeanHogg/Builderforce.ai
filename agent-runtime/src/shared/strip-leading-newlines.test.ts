import { describe, expect, it } from "vitest";
import { stripLeadingNewlines } from "./strip-leading-newlines.js";

describe("stripLeadingNewlines", () => {
  it("drops leading newlines and keeps the rest", () => {
    expect(stripLeadingNewlines("\n\n  text\n")).toBe("  text\n");
    expect(stripLeadingNewlines("text\n")).toBe("text\n");
    expect(stripLeadingNewlines(" \ntext")).toBe(" \ntext");
    expect(stripLeadingNewlines("\n\n")).toBe("");
    expect(stripLeadingNewlines("")).toBe("");
  });
});
