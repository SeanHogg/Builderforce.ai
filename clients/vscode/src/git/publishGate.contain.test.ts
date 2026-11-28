import * as path from "node:path";
import { describe, expect, it } from "vitest";
import { repoRelative } from "./publishGate";

const ROOT = path.resolve(path.parse(process.cwd()).root, "bf-gate", "b");

describe("repoRelative containment", () => {
  it("regression: a path inside the repository is repo-relative with forward slashes", () => {
    expect(repoRelative(ROOT, ROOT, path.join("src", "a.ts"))).toBe("src/a.ts");
    expect(repoRelative(ROOT, path.join(ROOT, "tools"), "x.ts")).toBe("tools/x.ts");
  });

  it("regression: the root itself is the empty relative path", () => {
    expect(repoRelative(ROOT, ROOT, ".")).toBe("");
  });

  it("regression: a ../ escape keeps its .. so the gate can see it leaves the repository", () => {
    expect(repoRelative(ROOT, ROOT, path.join("..", "x.ts"))).toBe("../x.ts");
  });

  it("regression: a prefix-sibling (b vs bc) is an escape, not a child", () => {
    expect(repoRelative(ROOT, `${ROOT}c`, "x.ts")).toBe("../bc/x.ts");
  });
});
