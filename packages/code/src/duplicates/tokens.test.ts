import { describe, expect, it } from "vitest";
import { isQuotedOrNumber, isWord, rawTokens } from "./tokens.js";

describe("tokens", () => {
  it("tokenizes words, literals and operator units", () => {
    expect(rawTokens("a = b?.c ?? 'x' + 12;")).toEqual(["a", "=", "b", "?.", "c", "??", "'x'", "+", "12", ";"]);
    expect(rawTokens("")).toEqual([]);
  });

  it("regression: isQuotedOrNumber is true for quotes, backticks and numbers only", () => {
    for (const t of ['"s"', "'s'", "`s`", "0", "42", "1.5"]) expect(isQuotedOrNumber(t)).toBe(true);
    for (const t of ["abc", "$x", "{", "=>", "", undefined]) expect(isQuotedOrNumber(t)).toBe(false);
  });

  it("isWord matches identifiers and keywords", () => {
    expect(isWord("abc")).toBe(true);
    expect(isWord("#p")).toBe(true);
    expect(isWord("'a'")).toBe(false);
  });
});
