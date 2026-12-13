import { describe, expect, it } from "vitest";
import { CACHE_DIR, excludeGlob, SCAN_EXCLUDED_FOLDERS } from "./ignoredCacheDir";

describe("excludeGlob", () => {
  it("skips dependencies, git data and our own cache root", () => {
    expect(SCAN_EXCLUDED_FOLDERS).toContain(CACHE_DIR[0]);
    // Changed on purpose: the scan list is now every ecosystem's dependency folder (the shared skip list), sorted, in ONE brace group.
    expect(excludeGlob()).toBe(`**/{${SCAN_EXCLUDED_FOLDERS.join(",")}}/**`);
    expect(SCAN_EXCLUDED_FOLDERS).toEqual([...SCAN_EXCLUDED_FOLDERS].sort());
    expect(excludeGlob().match(/\{/g)).toHaveLength(1);
  });
  it("regression: the bench extras (already in the shared list) add nothing twice", () => {
    expect(excludeGlob("dist", "out", "build", "coverage")).toBe(excludeGlob());
    expect(excludeGlob("custom")).toBe(`**/{${[...SCAN_EXCLUDED_FOLDERS, "custom"].join(",")}}/**`);
  });
  it("regression: the glob excludes every ecosystem's dependency folders and never a marker-conditioned source name", () => {
    for (const name of ["node_modules", ".git", ".builderforce", ".venv", "__pycache__", "Pods", "DerivedData", ".gradle", "_build", ".dart_tool"]) {
      expect(SCAN_EXCLUDED_FOLDERS, name).toContain(name);
    }
    for (const name of ["packages", "bin", "obj", "env", "deps", "src"]) expect(SCAN_EXCLUDED_FOLDERS, name).not.toContain(name);
  });
});
