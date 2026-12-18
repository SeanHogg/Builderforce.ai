import { describe, expect, it } from "vitest";
import { HeldFiles } from "./heldFiles.js";

describe("HeldFiles", () => {
  const held = () => new HeldFiles<{ stamp: string; value: number }, string>((entry, stamp) => entry.stamp === stamp);

  it("is current only for a held path at the same stamp", () => {
    const files = held();
    expect(files.isCurrent("a.ts", "s1")).toBe(false);
    files.set("a.ts", { stamp: "s1", value: 1 });
    expect(files.isCurrent("a.ts", "s1")).toBe(true);
    expect(files.isCurrent("a.ts", "s2")).toBe(false);
    expect(files.get("a.ts")?.value).toBe(1);
    expect(files.size).toBe(1);
  });

  it("retainOnly drops and returns every path not kept, in insertion order", () => {
    const files = held();
    for (const path of ["a.ts", "b.ts", "c.ts"]) files.set(path, { stamp: "s", value: 0 });
    expect(files.retainOnly(new Set(["b.ts"]))).toEqual(["a.ts", "c.ts"]);
    expect([...files.keys()]).toEqual(["b.ts"]);
    expect([...files].map(([path]) => path)).toEqual(["b.ts"]);
    expect(files.delete("b.ts")).toBe(true);
    expect(files.delete("b.ts")).toBe(false);
  });
});
