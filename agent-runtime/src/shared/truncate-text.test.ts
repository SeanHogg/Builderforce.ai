import { describe, expect, it } from "vitest";
import { truncateText } from "./truncate-text.js";

describe("truncateText (one head cut for web_fetch and the control UI)", () => {
  it("keeps a text within the cap whole and reports its length", () => {
    expect(truncateText("abc", 3)).toEqual({ text: "abc", truncated: false, total: 3 });
  });

  it("cuts to the first max characters and reports the original length", () => {
    expect(truncateText("abcdef", 4)).toEqual({ text: "abcd", truncated: true, total: 6 });
  });

  it("regression: a negative cap keeps nothing, never a slice from the end (web_fetch's old copy did)", () => {
    expect(truncateText("abcdef", -2)).toEqual({ text: "", truncated: true, total: 6 });
  });
});
