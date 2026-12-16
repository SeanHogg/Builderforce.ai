import { describe, expect, it } from "vitest";
import { resultObject } from "./readCoverage.js";

describe("resultObject", () => {
  it("returns a plain object as is and parses JSON object text", () => {
    const o = { ok: false };
    expect(resultObject(o)).toBe(o);
    expect(resultObject('{"ok":false,"n":2}')).toEqual({ ok: false, n: 2 });
  });

  it("is null for arrays, scalars, malformed or non-object JSON text", () => {
    expect(resultObject([1])).toBeNull();
    expect(resultObject(7)).toBeNull();
    expect(resultObject(null)).toBeNull();
    expect(resultObject("not json")).toBeNull();
    expect(resultObject("[1,2]")).toBeNull();
    expect(resultObject('"s"')).toBeNull();
  });

  it("regression: one parser serves the child coverage and the read ledger", () => {
    // Both hosts used to carry a private copy; they now import this one.
    expect(resultObject('  {"a":1}')).toEqual({ a: 1 });
  });
});
