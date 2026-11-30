import { describe, expect, it } from "vitest";
import { onceLatch } from "./onceLatch";

describe("onceLatch", () => {
  it("is true on the first call and false afterwards", () => {
    const latch = onceLatch();
    expect(latch()).toBe(true);
    expect(latch()).toBe(false);
    expect(latch()).toBe(false);
  });

  it("keeps two latches independent", () => {
    const a = onceLatch();
    const b = onceLatch();
    expect(a()).toBe(true);
    expect(b()).toBe(true);
    expect(a()).toBe(false);
    expect(b()).toBe(false);
  });
});
