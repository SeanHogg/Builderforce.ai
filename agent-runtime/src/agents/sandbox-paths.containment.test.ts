import path from "node:path";
import { describe, expect, it } from "vitest";
import { resolveSandboxPath } from "./sandbox-paths.js";

const root = path.resolve("/tmp/sbx-root");

describe("resolveSandboxPath containment (isPathInside)", () => {
  it("regression: a file inside the root resolves with a root-relative path", () => {
    const out = resolveSandboxPath({ filePath: "a/b.ts", cwd: root, root });
    expect(out.resolved).toBe(path.join(root, "a", "b.ts"));
    expect(out.relative).toBe(path.join("a", "b.ts"));
  });

  it("regression: the root itself is allowed with an empty relative", () => {
    expect(resolveSandboxPath({ filePath: ".", cwd: root, root })).toEqual({ resolved: root, relative: "" });
  });

  it("regression: traversal and a sibling that shares the prefix are refused", () => {
    expect(() => resolveSandboxPath({ filePath: "../x", cwd: root, root })).toThrow(/escapes sandbox root/);
    expect(() => resolveSandboxPath({ filePath: `${root}-evil/x`, cwd: root, root })).toThrow(/escapes sandbox root/);
  });

  it("regression: a name that merely starts with .. is a name, not a traversal", () => {
    expect(resolveSandboxPath({ filePath: "..foo/a.ts", cwd: root, root }).relative).toBe(path.join("..foo", "a.ts"));
  });
});
