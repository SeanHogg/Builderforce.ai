import { expect, it } from "vitest";
import { asObjectRecord } from "./utils.js";

it("asObjectRecord returns the same object, and null for arrays, null and primitives", () => {
  const value = { a: 1 };
  expect(asObjectRecord(value)).toBe(value);
  for (const other of [[], null, undefined, "text", 1, true]) {
    expect(asObjectRecord(other)).toBeNull();
  }
});
