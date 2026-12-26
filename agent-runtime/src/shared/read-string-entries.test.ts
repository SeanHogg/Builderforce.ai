import { describe, expect, it } from "vitest";
import { readStringEntries } from "./string-normalization.js";

describe("readStringEntries", () => {
  it("trims every entry's text and drops blanks", () => {
    expect(readStringEntries([" a ", 42, "", "  "])).toEqual(["a", "42"]);
  });

  it("is undefined for a non-array or when nothing is left", () => {
    for (const value of [undefined, null, "a", 7, {}, [], ["", " "]]) {
      expect(readStringEntries(value)).toBeUndefined();
    }
  });
});
