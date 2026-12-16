import { describe, expect, it } from "vitest";
import { formatConfigValue } from "./format.ts";

describe("formatConfigValue (one formatter for the channel extras in the agents and channels views)", () => {
  it("regression: scalars as written, objects as JSON, nothing or unserialisable as n/a", () => {
    expect(formatConfigValue("open")).toBe("open");
    expect(formatConfigValue(3)).toBe("3");
    expect(formatConfigValue(false)).toBe("false");
    expect(formatConfigValue({ a: 1 })).toBe('{"a":1}');
    expect(formatConfigValue(null)).toBe("n/a");
    expect(formatConfigValue(undefined)).toBe("n/a");
    const loop: Record<string, unknown> = {};
    loop.self = loop;
    expect(formatConfigValue(loop)).toBe("n/a");
  });
});
