import { mkdir, mkdtemp, realpath, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import * as path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { RunDelta } from "@builderforce/agent-tools/run-delta";
import { confinedPath, realFileUnder } from "./openCode";

const deltaNaming = (...files: string[]): RunDelta =>
  ({ impact: { changedFiles: files, dependents: [], entryPoints: [], renamed: [] }, excluded: [], dimensions: [] }) as unknown as RunDelta;

describe("openCode containment", () => {
  let base: string;
  let root: string;
  beforeEach(async () => {
    base = await realpath(await mkdtemp(path.join(tmpdir(), "bf-opencode-")));
    root = path.join(base, "b");
    await mkdir(path.join(root, "src"), { recursive: true });
    await writeFile(path.join(root, "src", "a.ts"), "x");
  });
  afterEach(() => rm(base, { recursive: true, force: true }));

  it("regression: confinedPath opens a named file inside the root", () => {
    expect(confinedPath(root, deltaNaming("src/a.ts"), "src/a.ts")).toBe(path.join(root, "src", "a.ts"));
  });

  it("regression: confinedPath refuses the root itself, a ../ escape and an absolute path", () => {
    const delta = deltaNaming(".", "../x.ts", "src/../../x.ts");
    expect(confinedPath(root, delta, ".")).toBeUndefined();
    expect(confinedPath(root, delta, "../x.ts")).toBeUndefined();
    expect(confinedPath(root, delta, "src/../../x.ts")).toBeUndefined();
    expect(confinedPath(root, deltaNaming(path.join(base, "x.ts")), path.join(base, "x.ts"))).toBeUndefined();
  });

  it("regression: realFileUnder accepts a real file inside and refuses the root and a missing file", async () => {
    expect(await realFileUnder(root, path.join(root, "src", "a.ts"))).toBe(path.join(root, "src", "a.ts"));
    expect(await realFileUnder(root, root)).toBeUndefined();
    expect(await realFileUnder(root, path.join(root, "src", "missing.ts"))).toBeUndefined();
  });

  it("regression: realFileUnder refuses a ../ escape and a prefix-sibling (b vs bc)", async () => {
    await writeFile(path.join(base, "outside.ts"), "x");
    await mkdir(path.join(base, "bc"), { recursive: true });
    await writeFile(path.join(base, "bc", "f.ts"), "x");
    expect(await realFileUnder(root, path.join(root, "..", "outside.ts"))).toBeUndefined();
    expect(await realFileUnder(root, path.join(base, "bc", "f.ts"))).toBeUndefined();
  });

  it("regression: realFileUnder refuses a link inside the root that points outside it", async () => {
    const outside = path.join(base, "elsewhere");
    await mkdir(outside, { recursive: true });
    await writeFile(path.join(outside, "secret.ts"), "x");
    // A junction on Windows (no symlink privilege needed); a plain directory symlink elsewhere.
    await symlink(outside, path.join(root, "link"), "junction");
    expect(await realFileUnder(root, path.join(root, "link", "secret.ts"))).toBeUndefined();
  });
});
