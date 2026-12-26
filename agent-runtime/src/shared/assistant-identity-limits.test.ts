import { describe, expect, it } from "vitest";
import { coerceIdentityValue } from "./assistant-identity-limits.js";

describe("coerceIdentityValue", () => {
  it("trims, then cuts to the limit", () => {
    expect(coerceIdentityValue("  Ada  ", 50)).toBe("Ada");
    expect(coerceIdentityValue("  abcdef", 3)).toBe("abc");
    expect(coerceIdentityValue("abc", 3)).toBe("abc");
  });

  it("is undefined for missing, blank and non-string values", () => {
    expect(coerceIdentityValue(undefined, 5)).toBeUndefined();
    expect(coerceIdentityValue("   ", 5)).toBeUndefined();
    expect(coerceIdentityValue(7 as unknown as string, 5)).toBeUndefined();
  });
});
