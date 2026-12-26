import { describe, expect, it } from "vitest";
import { Lru } from "./lru.js";

describe("Lru size and clear", () => {
  it("counts what it holds, never past its bound, and forgets everything on clear", () => {
    const lru = new Lru<number>(2);
    expect(lru.size).toBe(0);
    for (const [i, key] of ["a", "b", "c"].entries()) lru.set(key, i);
    expect(lru.size).toBe(2);
    lru.set("c", 9);
    expect(lru.size).toBe(2);
    lru.clear();
    expect(lru.size).toBe(0);
    expect(lru.get("c")).toBeUndefined();
  });
});
