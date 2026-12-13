import { describe, expect, it } from "vitest";
import { beforeUniverseOf } from "./sideContext";

describe("beforeUniverseOf", () => {
  it("regression: drops files the run created and restores files it deleted (absent from git's list after a git rm)", () => {
    const after = ["keep.ts", "created.ts"];
    const inRun = [{ path: "created.ts" }, { path: "deleted.ts", beforeHash: "h1" }, { path: "keep.ts", beforeHash: "h2" }];
    expect(beforeUniverseOf(after, inRun).sort()).toEqual(["deleted.ts", "keep.ts"]);
  });

  it("is the universe itself when the run touched nothing", () => {
    expect(beforeUniverseOf(["a.ts", "b.ts"], [])).toEqual(["a.ts", "b.ts"]);
  });
});
