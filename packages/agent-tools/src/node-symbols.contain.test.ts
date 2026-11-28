import { mkdtemp, mkdir, realpath, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { WorkspaceSymbolIndex } from "./node-symbols.js";

/** The index's own containment answer: a root-relative POSIX path, or null outside the root (or for the root). */
const relativeOf = (index: WorkspaceSymbolIndex, p: string): string | null =>
  (index as unknown as { relative(p: string): string | null }).relative(p);

describe("WorkspaceSymbolIndex containment", () => {
  let base: string;
  let root: string;
  let index: WorkspaceSymbolIndex;
  beforeEach(async () => {
    base = await realpath(await mkdtemp(join(tmpdir(), "bf-symidx-")));
    root = join(base, "b");
    await mkdir(root, { recursive: true });
    index = new WorkspaceSymbolIndex(root);
  });
  afterEach(() => rm(base, { recursive: true, force: true }));

  it("regression: a file inside the root is root-relative with forward slashes", () => {
    expect(relativeOf(index, join(root, "src", "a.ts"))).toBe("src/a.ts");
    expect(relativeOf(index, join("src", "a.ts"))).toBe("src/a.ts");
  });

  it("regression: the root itself is refused", () => {
    expect(relativeOf(index, root)).toBeNull();
  });

  it("regression: a ../ escape is refused", () => {
    expect(relativeOf(index, join(root, "..", "x.ts"))).toBeNull();
  });

  it("regression: a prefix-sibling (b vs bc) is refused", () => {
    expect(relativeOf(index, join(base, "bc", "x.ts"))).toBeNull();
  });

  it("regression: a name that merely starts with two dots is inside, not a traversal", () => {
    expect(relativeOf(index, join(root, "..hidden", "a.ts"))).toBe("..hidden/a.ts");
  });
});
