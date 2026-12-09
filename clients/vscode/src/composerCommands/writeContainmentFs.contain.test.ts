import { mkdir, mkdtemp, realpath, rm, symlink } from "node:fs/promises";
import { tmpdir } from "node:os";
import * as path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { within, writeRefusal } from "./writeContainmentFs";

describe("write containment: the folder boundary", () => {
  let base: string;
  let root: string;
  beforeEach(async () => {
    base = await realpath(await mkdtemp(path.join(tmpdir(), "bf-wcontain-")));
    root = path.join(base, "b");
    await mkdir(root, { recursive: true });
  });
  afterEach(() => rm(base, { recursive: true, force: true }));

  it("regression: within accepts the root and a file inside it", () => {
    expect(within(root, root)).toBe(true);
    expect(within(root, path.join(root, "a", "b.txt"))).toBe(true);
  });

  it("regression: within refuses a ../ escape and a prefix-sibling (b vs bc)", () => {
    expect(within(root, path.join(root, "..", "x.txt"))).toBe(false);
    expect(within(root, path.join(base, "bc", "x.txt"))).toBe(false);
  });

  it("regression: a write inside is allowed; the root itself, a ../ escape and a prefix-sibling are refused", async () => {
    expect(await writeRefusal(path.join(root, "new", "a.txt"), root)).toBeUndefined();
    expect(await writeRefusal(root, root)).toBe("outside-folder");
    expect(await writeRefusal(path.join(root, "..", "x.txt"), root)).toBe("outside-folder");
    expect(await writeRefusal(path.join(base, "bc", "x.txt"), root)).toBe("outside-folder");
  });

  it("regression: a write through a link that points outside the folder is refused", async () => {
    const outside = path.join(base, "elsewhere");
    await mkdir(outside, { recursive: true });
    await symlink(outside, path.join(root, "link"), "junction");
    expect(await writeRefusal(path.join(root, "link", "a.txt"), root)).toBe("symlink");
  });
});
