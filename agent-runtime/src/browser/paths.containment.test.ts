import path from "node:path";
import { describe, expect, it } from "vitest";
import { resolvePathWithinRoot } from "./paths.js";

const root = path.resolve("/tmp/browser-root");
const call = (requestedPath: string) =>
  resolvePathWithinRoot({ rootDir: root, requestedPath, scopeLabel: "the root", defaultFileName: "d.bin" });

describe("resolvePathWithinRoot containment (isPathInside)", () => {
  it("regression: a path inside the root resolves", () => {
    expect(call("a/b.png")).toEqual({ ok: true, path: path.join(root, "a", "b.png") });
  });

  it("regression: the root itself, a traversal and a prefix-sharing sibling are refused", () => {
    expect(call(".").ok).toBe(false);
    expect(call("../x").ok).toBe(false);
    expect(call(`${root}-evil/x`).ok).toBe(false);
  });
});
