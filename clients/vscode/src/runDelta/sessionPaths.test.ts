import * as fs from "node:fs/promises";
import * as os from "node:os";
import * as path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { realpathLoose, sessionScope } from "./sessionPaths";

const dirs: string[] = [];
afterEach(async () => { for (const d of dirs.splice(0)) await fs.rm(d, { recursive: true, force: true }); });

async function tempRepo(): Promise<string> {
  const dir = await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(), "bf-scope-")));
  dirs.push(dir);
  await fs.mkdir(path.join(dir, "app", "src"), { recursive: true });
  return dir;
}

/** A directory link when the platform lets this user create one (a junction on Windows), else undefined. */
async function linkTo(target: string, link: string): Promise<boolean> {
  try {
    await fs.symlink(target, link, "junction");
    return true;
  } catch {
    return false;
  }
}

describe("realpathLoose", () => {
  it("resolves a path that no longer exists through its nearest existing parent", async () => {
    const repo = await tempRepo();
    expect(await realpathLoose(path.join(repo, "app", "src", "gone", "deleted.ts"))).toBe(path.join(repo, "app", "src", "gone", "deleted.ts"));
  });
});

describe("sessionScope", () => {
  it("maps relative paths against the workspace root and absolute ones directly, dropping paths outside the repository", async () => {
    const repo = await tempRepo();
    const scope = await sessionScope(path.join(repo, "app"), repo, ["src/a.ts", path.join(repo, "b.ts"), path.join(os.tmpdir(), "elsewhere", "c.ts"), "../../x.ts"]);
    expect([...scope.paths!].sort()).toEqual(["app/src/a.ts", "b.ts"]);
    expect(scope.has("app/src/a.ts")).toBe(true);
    expect(scope.has("app/src/other.ts")).toBe(false);
  });

  it("regression: without paths, a workspace that is a subfolder of the repository scopes to that subtree", async () => {
    const repo = await tempRepo();
    const scope = await sessionScope(path.join(repo, "app"), repo, undefined);
    expect(scope.paths).toBeUndefined();
    expect(scope.has("app/src/a.ts")).toBe(true);
    expect(scope.has("app")).toBe(true);
    expect(scope.has("application/x.ts")).toBe(false);
    expect(scope.has("other/x.ts")).toBe(false);
  });

  it("without paths, a workspace that is the repository root counts every file", async () => {
    const repo = await tempRepo();
    expect((await sessionScope(repo, repo, undefined)).has("anything/at/all.ts")).toBe(true);
  });

  it("regression: a symlinked or junctioned workspace maps its files into the repository, not outside it", async () => {
    const repo = await tempRepo();
    const link = path.join(os.tmpdir(), `bf-scope-link-${path.basename(repo)}`);
    if (!(await linkTo(repo, link))) return; // this platform/user cannot create a link
    dirs.push(link);
    const scope = await sessionScope(link, repo, ["app/src/a.ts", path.join(link, "app", "src", "b.ts")]);
    expect([...scope.paths!].sort()).toEqual(["app/src/a.ts", "app/src/b.ts"]);
  });
});
