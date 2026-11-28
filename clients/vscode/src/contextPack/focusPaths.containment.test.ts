import * as path from "node:path";
import { describe, expect, it } from "vitest";
import { resolveUnderRoot, workspaceRelative } from "./focusPaths";

const root = path.resolve("/tmp/focus-root");

describe("resolveUnderRoot containment (isPathInside)", () => {
  it("regression: a relative and an absolute path under the root resolve", () => {
    expect(resolveUnderRoot(root, "src/a.ts")).toBe(path.join(root, "src", "a.ts"));
    expect(resolveUnderRoot(root, path.join(root, "src", "a.ts"))).toBe(path.join(root, "src", "a.ts"));
  });

  it("regression: the root itself, a traversal and a prefix-sharing sibling are refused", () => {
    expect(resolveUnderRoot(root, ".")).toBeUndefined();
    expect(resolveUnderRoot(root, "../x")).toBeUndefined();
    expect(resolveUnderRoot(root, `${root}-evil/x.ts`)).toBeUndefined();
    expect(resolveUnderRoot("", "a.ts")).toBeUndefined();
  });

  it("regression: a name starting with .. is a name, not a traversal", () => {
    expect(resolveUnderRoot(root, "..foo/a.ts")).toBe(path.join(root, "..foo", "a.ts"));
  });
});

describe("workspaceRelative (toPosixRel)", () => {
  it("regression: forward-slash form of an absolute path under the root", () => {
    expect(workspaceRelative(root, path.join(root, "src", "a.ts"))).toBe("src/a.ts");
  });
});
