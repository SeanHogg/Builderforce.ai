import { describe, expect, it } from "vitest";
import { readBooleanParam } from "./common.js";

describe("readBooleanParam", () => {
  it("reads booleans and true/false text", () => {
    expect(readBooleanParam({ a: true }, "a")).toBe(true);
    expect(readBooleanParam({ a: false }, "a")).toBe(false);
    expect(readBooleanParam({ a: " TRUE " }, "a")).toBe(true);
    expect(readBooleanParam({ a: "False" }, "a")).toBe(false);
  });

  it("returns undefined for anything else", () => {
    for (const value of ["yes", "", 1, 0, null, undefined, {}]) {
      expect(readBooleanParam({ a: value }, "a")).toBeUndefined();
    }
  });
});
