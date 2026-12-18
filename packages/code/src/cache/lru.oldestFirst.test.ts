import { describe, expect, it } from "vitest";
import { Lru } from "./lru.js";

describe("Lru oldestFirst and delete", () => {
  it("lists entries least recently used first without touching recency, and deletes by key", () => {
    const lru = new Lru<number>(3);
    lru.set("a", 1);
    lru.set("b", 2);
    lru.set("c", 3);
    lru.get("a");
    expect(lru.oldestFirst()).toEqual([["b", 2], ["c", 3], ["a", 1]]);
    expect(lru.oldestFirst()).toEqual([["b", 2], ["c", 3], ["a", 1]]);
    expect(lru.delete("c")).toBe(true);
    expect(lru.delete("c")).toBe(false);
    expect(lru.oldestFirst().map(([key]) => key)).toEqual(["b", "a"]);
  });
});
