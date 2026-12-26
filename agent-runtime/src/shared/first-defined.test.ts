import { describe, expect, it } from "vitest";
import { firstDefined } from "./first-defined.js";

describe("firstDefined", () => {
  it("skips only undefined", () => {
    expect(firstDefined(undefined, false, true)).toBe(false);
    expect(firstDefined<string | null>(undefined, null, "x")).toBeNull();
    expect(firstDefined(undefined, undefined)).toBeUndefined();
  });
});
