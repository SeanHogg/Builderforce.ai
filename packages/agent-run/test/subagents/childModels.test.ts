import { describe, expect, it } from "vitest";
import { childModels, sameChildModel } from "../../src/policy/subagents/childModels.js";

describe("childModels", () => {
  it("regression: by default every child runs on its owner's model (production is unchanged)", () => {
    const owner = { name: "owner" };
    const next = childModels(owner);
    expect([next(), next(), next()]).toEqual([owner, owner, owner]);
    expect(next()).toBe(owner);
    expect(sameChildModel(4, owner)).toBe(owner);
  });

  it("regression: a seam gets each spawn's own index, in spawn order", () => {
    const next = childModels("owner", (n, parent) => `${parent}/child:${n}`);
    expect([next(), next(), next()]).toEqual(["owner/child:0", "owner/child:1", "owner/child:2"]);
  });

  it("counts per owner: a second owner's children start again at 0", () => {
    const seam = (n: number, parent: string) => `${parent}:${n}`;
    const a = childModels("a", seam);
    const b = childModels("b", seam);
    expect([a(), a(), b()]).toEqual(["a:0", "a:1", "b:0"]);
  });
});
