import { describe, expect, it } from "vitest";
import { uniqueStringEntries } from "./unique-string-entries.js";

describe("uniqueStringEntries", () => {
  it("trims, drops blanks and keeps the first occurrence in order", () => {
    expect(uniqueStringEntries([" b ", "a", "", "  ", "b", "a ", "c"])).toEqual(["b", "a", "c"]);
  });

  it("treats a nullish entry as blank and a number as its text", () => {
    expect(uniqueStringEntries([null, undefined, 42, "42"])).toEqual(["42"]);
  });

  it("keeps entries that differ only by case", () => {
    expect(uniqueStringEntries(["Key", "key"])).toEqual(["Key", "key"]);
  });
});
