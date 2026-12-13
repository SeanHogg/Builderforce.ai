import { describe, expect, it } from "vitest";
import { hash64 } from "../duplicates/hash.js";
import { fnv1a32Bucket, fnv1a64Hex, FNV_SECOND_SEED } from "./fnv.js";

describe("fnv1a64Hex", () => {
  it("regression: pins the stamps grantFingerprint and workforceAgentRef produced before they shared it", () => {
    expect(FNV_SECOND_SEED).toBe(0x9747b28c);
    expect(fnv1a64Hex("")).toBe("811c9dc59747b28c");
    expect(fnv1a64Hex("abc")).toBe("1a47e90bacf442a4");
    expect(fnv1a64Hex("hello")).toBe("4f9f2cab39d0e0ec");
  });

  it("is 16 lowercase hex characters", () => {
    expect(fnv1a64Hex("anything at all")).toMatch(/^[0-9a-f]{16}$/);
  });

  it("regression: the duplicate detector keeps its own second lane, so its stored unit keys are unchanged", () => {
    expect(hash64("")).toBe("811c9dc59e3779b9");
    expect(hash64("abc")).toBe("1a47e90b58756287");
    expect(hash64("hello")).toBe("4f9f2cab21793a17");
    expect(fnv1a64Hex("hello", 0x9e3779b9)).toBe(hash64("hello"));
  });
});

describe("fnv1a32Bucket", () => {
  it("regression: an empty input stays the unsigned offset basis, as the inline hashes returned it", () => {
    expect(fnv1a32Bucket("")).toBe(2166136261);
  });

  it("reads a non-empty hash as the signed 32-bit value", () => {
    expect(fnv1a32Bucket("a")).toBe(-468965076);
    expect(fnv1a32Bucket("hello")).toBe(1335831723);
  });
});
