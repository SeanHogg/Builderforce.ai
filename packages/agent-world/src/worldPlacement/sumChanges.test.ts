import { describe, expect, it } from "vitest";
import { floorChanges, sumChanges } from "./interior.js";

const changes = new Map([
  ["a.ts", { add: 10, del: 2 }],
  ["b.ts", { add: 2, del: 1 }],
  ["c.ts", { add: -5, del: 4 }],
]);

describe("sumChanges", () => {
  it("sums lines added and removed over the files, negative counts reading as none", () => {
    expect(sumChanges(["a.ts", "b.ts"], changes)).toEqual({ add: 12, del: 3 });
    expect(sumChanges(["c.ts", "missing.ts"], changes)).toEqual({ add: 0, del: 4 });
    expect(sumChanges(["a.ts"])).toEqual({ add: 0, del: 0 });
  });

  it("is the sum a floor's ±N reads", () => {
    expect(floorChanges(["a.ts", "b.ts", "c.ts"], changes)).toBe(19);
  });
});
