import { mkdtemp, mkdir, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// Count every process the modules start, while still running the real one.
const spawned = vi.hoisted(() => ({ args: [] as string[][] }));
vi.mock("node:child_process", async (importOriginal) => {
  const real = await importOriginal<typeof import("node:child_process")>();
  return {
    ...real,
    spawn: ((command: string, args: readonly string[], options: object) => {
      spawned.args.push([command, ...args]);
      return real.spawn(command, args, options);
    }) as typeof real.spawn,
  };
});

const { gitIgnoredMatcher, gitIgnoredSubset } = await import("./node-git-ignore.js");
const { gitDirAbove } = await import("./node-knowledge/gitDiscovery.js");

const GIT_LOCATION_ENV = ["GIT_DIR", "GIT_WORK_TREE", "GIT_COMMON_DIR"] as const;

describe("gitDirAbove (the one in-process git discovery)", () => {
  let base: string;
  beforeEach(async () => {
    base = await mkdtemp(join(tmpdir(), "bf-gitdisc-"));
    spawned.args.length = 0;
  });
  afterEach(async () => {
    await rm(base, { recursive: true, force: true });
  });

  it("is false for a folder with no .git on its path", async (ctx) => {
    if (await gitDirAbove(tmpdir(), undefined, {})) ctx.skip(); // a .git above the temp folder: the precondition does not hold here
    expect(await gitDirAbove(base, undefined, {})).toBe(false);
  });

  it("finds a .git folder at the root or any ancestor", async () => {
    await mkdir(join(base, ".git"));
    await mkdir(join(base, "a", "b"), { recursive: true });
    expect(await gitDirAbove(base, undefined, {})).toBe(true);
    expect(await gitDirAbove(join(base, "a", "b"), undefined, {})).toBe(true);
  });

  it("finds the .git FILE a linked worktree or submodule has", async () => {
    await writeFile(join(base, ".git"), "gitdir: /elsewhere/.git/worktrees/x\n");
    expect(await gitDirAbove(base, undefined, {})).toBe(true);
  });

  it("defers to git when the environment names the repository (GIT_DIR, GIT_WORK_TREE, GIT_COMMON_DIR), without a stat", async () => {
    const stat = vi.fn(async (): Promise<never> => { throw Object.assign(new Error("ENOENT"), { code: "ENOENT" }); });
    for (const name of GIT_LOCATION_ENV) {
      expect(await gitDirAbove(base, stat, { [name]: "/some/repo" })).toBe(true);
    }
    expect(stat).not.toHaveBeenCalled();
  });

  it("regression: a stat that fails for another reason than absent (EACCES, EPERM, EBUSY, EIO, ELOOP) answers true, never 'no repo'", async () => {
    for (const code of ["EACCES", "EPERM", "EBUSY", "EIO", "ETIMEDOUT", "ELOOP"]) {
      const failing = async (): Promise<never> => { throw Object.assign(new Error(code), { code }); };
      expect(await gitDirAbove(base, failing, {})).toBe(true);
    }
  });

  it("walks the real path of a symlinked root too", async (ctx) => {
    const repo = join(base, "repo");
    await mkdir(join(repo, ".git"), { recursive: true });
    await mkdir(join(repo, "pkg"));
    const outside = join(base, "outside");
    await mkdir(outside);
    const link = join(outside, "link");
    const linked = await symlink(join(repo, "pkg"), link, "junction").then(() => true, () => false);
    if (!linked) ctx.skip(); // this host cannot make links
    expect(await gitDirAbove(link, undefined, {})).toBe(true);
  });

  it("asks each folder once and starts no process", async () => {
    const asked: string[] = [];
    const missing = async (p: string): Promise<never> => { asked.push(p); throw Object.assign(new Error("ENOENT"), { code: "ENOENT" }); };
    expect(await gitDirAbove(join(base, "a", "b"), missing, {})).toBe(false);
    expect(new Set(asked).size).toBe(asked.length);
    expect(spawned.args).toEqual([]);
  });
});

describe("regression: ignore matching outside a git work tree starts no git process", () => {
  let outside: string;
  beforeEach(async (ctx) => {
    for (const name of GIT_LOCATION_ENV) vi.stubEnv(name, undefined);
    outside = await mkdtemp(join(tmpdir(), "bf-nogit-spawn-"));
    spawned.args.length = 0;
    // A host with a .git above its temp folder cannot show the fast path: skipped visibly, never passed vacuously.
    if (await gitDirAbove(outside)) ctx.skip();
  });
  afterEach(async () => {
    vi.unstubAllEnvs();
    await rm(outside, { recursive: true, force: true });
  });

  it("gitIgnoredMatcher answers 'nothing ignored' with no spawn (it ran `git ls-files` on every search)", async () => {
    const isIgnored = await gitIgnoredMatcher(outside);
    expect(isIgnored("anything.local.md")).toBe(false);
    expect(spawned.args).toEqual([]);
  });

  it("gitIgnoredSubset answers the empty set with no spawn", async () => {
    expect((await gitIgnoredSubset(outside, ["anything.local.md"])).size).toBe(0);
    expect(spawned.args).toEqual([]);
  });

  it("still asks git inside a work tree", async () => {
    await mkdir(join(outside, ".git"));
    await gitIgnoredMatcher(outside);
    expect(spawned.args.some(([command, sub]) => command === "git" && sub === "ls-files")).toBe(true);
  });
});
