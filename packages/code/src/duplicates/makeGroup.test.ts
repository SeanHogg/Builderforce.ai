import { describe, expect, it } from "vitest";
import { handUnit } from "./handUnits.fixture.js";
import { makeGroup, memberName } from "./makeGroup.js";

describe("makeGroup member names", () => {
  it("regression: an out-of-line C++ method reports its qualified name `Box::total`", () => {
    const method = handUnit("src/box.cpp", "total", { kind: "method", qualifiedName: "Box::total", language: "cpp" });
    const copy = handUnit("src/crate.cpp", "total", { kind: "method", qualifiedName: "Crate::total", language: "cpp" });
    const g = makeGroup("exact", "h", [copy, method]);
    expect(g.members.map((m) => m.name)).toEqual(["Box::total", "Crate::total"]);
    expect(g.name).toBeUndefined();
  });

  it("regression: the shared name is the qualified one when every member shares it, else the bare name", () => {
    const a = handUnit("src/a.cpp", "total", { qualifiedName: "Box::total" });
    const b = handUnit("src/b.cpp", "total", { qualifiedName: "Box::total" });
    expect(makeGroup("near", "h", [a, b]).name).toBe("Box::total");
    expect(makeGroup("near", "h", [handUnit("a.ts", "f"), handUnit("b.ts", "f")]).name).toBe("f");
    expect(memberName({ name: "total" })).toBe("total");
  });
});
