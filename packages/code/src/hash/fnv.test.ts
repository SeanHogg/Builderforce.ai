import { describe, expect, it } from "vitest";
import { fnv1a32, FNV_OFFSET_BASIS } from "./fnv.js";

describe("fnv1a32", () => {
  it("regression: pins the 32-bit FNV-1a output every migrated caller depends on", () => {
    // The empty string hashes to the offset basis (0x811c9dc5).
    expect(fnv1a32("")).toBe(2166136261);
    expect(fnv1a32("")).toBe(FNV_OFFSET_BASIS);
    // Reference vectors: hash ^= code unit, then hash *= 0x01000193, mod 2^32.
    expect(fnv1a32("a")).toBe(3826002220); // 0xe40c292c
    expect(fnv1a32("hello")).toBe(1335831723); // 0x4f9f2cab
  });

  it("regression: hashes UTF-16 code units, so non-ASCII text is stable", () => {
    expect(fnv1a32("héllo 世界")).toBe(1364499863); // 0x51549d97
    // An astral character is its two surrogate code units, not one code point.
    expect(fnv1a32("😀")).toBe(3409036472); // 0xcb31c4b8
  });

  it("regression: a custom seed replaces the offset basis (a second independent lane)", () => {
    expect(fnv1a32("", 0x9747b28c)).toBe(2538058380); // the seed itself, as an unsigned integer
    expect(fnv1a32("hello", 0x9747b28c)).toBe(969990380);
    expect(fnv1a32("hello", 0x9747b28c)).not.toBe(fnv1a32("hello"));
  });

  it("regression: chaining a hash as the next seed equals one pass over the concatenation", () => {
    expect(fnv1a32("lo", fnv1a32("hel"))).toBe(fnv1a32("hello"));
  });
});
