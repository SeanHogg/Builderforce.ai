import { afterEach, beforeEach, describe, expect, it } from "vitest";
import * as fs from "node:fs/promises";
import * as os from "node:os";
import * as path from "node:path";
import { discoverCheckouts, listCheckouts } from "./workspaceCheckouts";

let root: string;
const mk = (rel: string) => fs.mkdir(path.join(root, rel), { recursive: true });
const repo = (rel: string) => mk(`${rel}/.git`);

beforeEach(async () => {
  root = await fs.mkdtemp(path.join(os.tmpdir(), "bf-checkouts-"));
});
afterEach(async () => {
  await fs.rm(root, { recursive: true, force: true });
});

describe("discoverCheckouts", () => {
  it("returns root-relative POSIX paths in sorted order", async () => {
    await repo("zeta");
    await repo("alpha");
    await repo("group/inner");
    expect(await discoverCheckouts(root)).toEqual(["alpha", "group/inner", "zeta"]);
  });

  it("respects the depth bound", async () => {
    await repo("a/b/c/deep");
    expect(await discoverCheckouts(root, { maxDepth: 3 })).toEqual([]);
    await repo("a/b/ok");
    expect(await discoverCheckouts(root, { maxDepth: 3 })).toEqual(["a/b/ok"]);
    expect(await discoverCheckouts(root, { maxDepth: 2 })).toEqual([]);
    expect(await discoverCheckouts(root, { maxDepth: 4 })).toEqual(["a/b/c/deep", "a/b/ok"]);
  });

  it("skips dot-dirs, node_modules and host skip dirs below the top level", async () => {
    await repo(".hidden/r");
    await repo("node_modules/r");
    await repo("group/dist/r");
    await repo("group/real");
    expect(await discoverCheckouts(root)).toEqual(["group/real"]);
  });

  it("does not descend into a checkout", async () => {
    await repo("outer");
    await repo("outer/nested");
    expect(await discoverCheckouts(root)).toEqual(["outer"]);
  });
});

describe("listCheckouts", () => {
  it("regression: returns the top-level checkouts of a flat container, as before", async () => {
    await repo("one");
    await repo("two");
    await mk("plain");
    await repo(".dot");
    await repo("node_modules");
    await repo("group/nested");
    expect([...(await listCheckouts(root))].sort()).toEqual(["one", "two"]);
  });

  it("regression: a top-level checkout named like a skip dir is still listed", async () => {
    await repo("vendor");
    expect(await listCheckouts(root)).toEqual(["vendor"]);
  });
});
