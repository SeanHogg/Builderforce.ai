import { describe, expect, it } from "vitest";
import { readParentIdParam } from "./discord-parent-id-param.js";

describe("readParentIdParam", () => {
  it("clears on clearParent or an explicit null", () => {
    expect(readParentIdParam({ clearParent: true, parentId: "1" })).toBeNull();
    expect(readParentIdParam({ parentId: null })).toBeNull();
  });

  it("reads the id, and leaves the parent unchanged when absent", () => {
    expect(readParentIdParam({ parentId: " 123 " })).toBe("123");
    expect(readParentIdParam({ clearParent: false })).toBeUndefined();
  });
});
