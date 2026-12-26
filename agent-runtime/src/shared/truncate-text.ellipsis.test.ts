import { describe, expect, it } from "vitest";
import { shortenText, shortenToOneLine } from "./truncate-text.js";

describe("shortenText", () => {
  it("keeps a text within the cap and cuts a longer one to the cap including the ellipsis", () => {
    expect(shortenText("abc", 3)).toBe("abc");
    expect(shortenText("abcdef", 4)).toBe("abc…");
    expect(shortenText("abc", 0)).toBe("…");
  });

  it("counts code points, so an emoji is never split", () => {
    expect(shortenText("😀😀😀", 3)).toBe("😀😀😀");
    expect(shortenText("😀😀😀", 2)).toBe("😀…");
  });

  it("keeps whitespace as it is", () => {
    expect(shortenText(" a\nb ", 10)).toBe(" a\nb ");
  });
});

describe("shortenToOneLine", () => {
  it("collapses whitespace before measuring", () => {
    expect(shortenToOneLine("  a \n\t b  ", 3)).toBe("a b");
    expect(shortenToOneLine(" \n ", 5)).toBe("");
  });

  it("cuts to the cap including the ellipsis", () => {
    expect(shortenToOneLine("abc  def", 5)).toBe("abc …");
    expect(shortenToOneLine("abc", 0)).toBe("…");
  });
});
