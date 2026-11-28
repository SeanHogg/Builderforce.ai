import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { applyPatch } from "./apply-patch.js";

const addPatch = (file: string) => `*** Begin Patch
*** Add File: ${file}
+hello
*** End Patch`;

describe("applyPatch containment", () => {
  let base: string;
  let cwd: string;
  beforeEach(async () => {
    base = await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(), "builderforce-patch-contain-")));
    cwd = path.join(base, "b");
    await fs.mkdir(cwd, { recursive: true });
  });
  afterEach(() => fs.rm(base, { recursive: true, force: true }));

  it("regression: a file inside the workspace is reported relative to it", async () => {
    const result = await applyPatch(addPatch("sub/a.txt"), { cwd });
    expect(result.summary.added).toEqual(["sub/a.txt".split("/").join(path.sep)]);
  });

  it("regression: by default a ../ escape and a prefix-sibling (b vs bc) are refused and nothing is written", async () => {
    await expect(applyPatch(addPatch("../x.txt"), { cwd })).rejects.toThrow();
    await expect(applyPatch(addPatch(path.join(base, "bc", "a.txt")), { cwd })).rejects.toThrow();
    await expect(fs.stat(path.join(base, "x.txt"))).rejects.toThrow();
    await expect(fs.stat(path.join(base, "bc", "a.txt"))).rejects.toThrow();
  });

  it("regression: with the workspace restriction off, an outside path is reported absolute, never as a ../ relative", async () => {
    const escaped = await applyPatch(addPatch("../x.txt"), { cwd, workspaceOnly: false });
    expect(escaped.summary.added).toEqual([path.join(base, "x.txt")]);
    const sibling = path.join(base, "bc", "a.txt");
    const result = await applyPatch(addPatch(sibling), { cwd, workspaceOnly: false });
    expect(result.summary.added).toEqual([sibling]);
  });
});
