import { describe, expect, it } from "vitest";
import { safeEqualSecret } from "./secret-equal.js";

describe("safeEqualSecret with multi-byte and empty text", () => {
  it("equal character counts with different byte lengths do not throw", () => {
    expect(safeEqualSecret("éa", "aa")).toBe(false);
    expect(safeEqualSecret("aa", "éa")).toBe(false);
  });

  it("matches identical multi-byte text", () => {
    expect(safeEqualSecret("é€😀", "é€😀")).toBe(true);
  });

  it("matches two empty strings, so a caller must reject an unset secret itself", () => {
    expect(safeEqualSecret("", "")).toBe(true);
    expect(safeEqualSecret("", "a")).toBe(false);
  });
});
