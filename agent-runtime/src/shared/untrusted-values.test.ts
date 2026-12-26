import { describe, expect, it } from "vitest";
import { normalizeIdText, primitiveText, trimmedStringArray } from "./string-normalization.js";

describe("trimmedStringArray", () => {
  it("keeps trimmed non-empty strings and drops everything else", () => {
    expect(trimmedStringArray([" a ", "", 4, null, "b"])).toEqual(["a", "b"]);
  });

  it("is empty for a non-array", () => {
    expect(trimmedStringArray("a,b")).toEqual([]);
    expect(trimmedStringArray(undefined)).toEqual([]);
  });
});

describe("normalizeIdText", () => {
  it("accepts strings, numbers and bigints", () => {
    expect(normalizeIdText(" 12 ")).toBe("12");
    expect(normalizeIdText(12)).toBe("12");
    expect(normalizeIdText(1234567890123456789n)).toBe("1234567890123456789");
  });

  it("is blank for anything else", () => {
    expect(normalizeIdText(true)).toBe("");
    expect(normalizeIdText(null)).toBe("");
    expect(normalizeIdText({})).toBe("");
  });
});

describe("primitiveText", () => {
  it("returns strings untrimmed and stringifies numbers and booleans", () => {
    expect(primitiveText(" a ")).toBe(" a ");
    expect(primitiveText(0)).toBe("0");
    expect(primitiveText(false)).toBe("false");
  });

  it("uses the fallback for other values, not for an empty string", () => {
    expect(primitiveText(undefined)).toBe("");
    expect(primitiveText({}, "tool")).toBe("tool");
    expect(primitiveText("", "tool")).toBe("");
  });
});
