import { afterEach, beforeEach, describe, expect, it } from "vitest";
import * as fs from "node:fs/promises";
import * as os from "node:os";
import * as path from "node:path";
import { builderforceScopes, resetBuilderforceScopesCache } from "./builderforceScopes";

let root: string;
const mk = (rel: string) => fs.mkdir(path.join(root, rel), { recursive: true });
const repo = (rel: string) => mk(`${rel}/.git`);

beforeEach(async () => {
  resetBuilderforceScopesCache();
  root = await fs.mkdtemp(path.join(os.tmpdir(), "bf-scopes-"));
});
afterEach(async () => {
  await fs.rm(root, { recursive: true, force: true });
});

describe("builderforceScopes", () => {
  it("a repository is one folder scope", async () => {
    await mk(".git");
    await repo("sub");
    expect(await builderforceScopes(root)).toEqual([{ root, rel: "", kind: "folder" }]);
  });

  it("a plain folder without checkouts is one folder scope", async () => {
    await mk("src");
    expect(await builderforceScopes(root)).toEqual([{ root, rel: "", kind: "folder" }]);
  });

  it("a container is the folder first, then each checkout (with or without a .builderforce)", async () => {
    await repo("b-repo");
    await repo("a-repo");
    await mk("a-repo/.builderforce");
    const scopes = await builderforceScopes(root);
    expect(scopes).toEqual([
      { root, rel: "", kind: "folder" },
      { root: path.join(root, "a-repo"), rel: "a-repo", kind: "checkout" },
      { root: path.join(root, "b-repo"), rel: "b-repo", kind: "checkout" },
    ]);
  });

  it("serves a repeat call from the cache, and a new checkout invalidates it", async () => {
    await repo("one");
    const first = await builderforceScopes(root);
    expect(await builderforceScopes(root)).toBe(first);
    // Force a distinct mtime so the token changes even on coarse-grained filesystems.
    await repo("two");
    const later = new Date(Date.now() + 5_000);
    await fs.utimes(root, later, later);
    const next = await builderforceScopes(root);
    expect(next).not.toBe(first);
    expect(next.map((s) => s.rel)).toEqual(["", "one", "two"]);
  });
});

it("regression: adding a checkout marker takes precedence over cached nested scopes", async () => {
  await repo("nested");
  expect(await builderforceScopes(root)).toHaveLength(2);
  await fs.writeFile(path.join(root, ".git"), "gitdir: ../some-worktree");
  expect(await builderforceScopes(root)).toEqual([{ root, rel: "", kind: "folder" }]);
});
