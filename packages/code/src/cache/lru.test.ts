import { describe, expect, it } from "vitest";
import { Lru } from "./lru.js";

describe("Lru", () => {
  it("evicts the least recently used entry beyond its bound", () => {
    const lru = new Lru<number>(2);
    lru.set("a", 1);
    lru.set("b", 2);
    lru.get("a");
    lru.set("c", 3);
    expect(lru.get("b")).toBeUndefined();
    expect(lru.get("a")).toBe(1);
    expect(lru.get("c")).toBe(3);
  });

  it("drops every key under a prefix", () => {
    const lru = new Lru<number>(5);
    lru.set("g1:x", 1);
    lru.set("g1:y", 2);
    lru.set("g2:x", 3);
    lru.dropPrefix("g1:");
    expect(lru.get("g1:x")).toBeUndefined();
    expect(lru.get("g1:y")).toBeUndefined();
    expect(lru.get("g2:x")).toBe(3);
  });
});
