import { mkdtemp, mkdir, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// Count every process the module starts, while still running the real one.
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

const { gitIgnoredMatcher, gitIgnoredSubset, mayHaveGitWorkTree } = await import("./node-git-ignore.js");

describe("mayHaveGitWorkTree", () => {
  let base: string;
  beforeEach(async () => {
    base = await mkdtemp(join(tmpdir(), "bf-gitdisc-"));
    spawned.args.length = 0;
  });
  afterEach(async () => {
    await rm(base, { recursive: true, force: true });
  });

  it("is false for a folder with no .git on its path", async () => {
    expect(await mayHaveGitWorkTree(base, {})).toBe(false);
  });

  it("finds a .git folder at the root or any ancestor", async () => {
    await mkdir(join(base, ".git"));
    await mkdir(join(base, "a", "b"), { recursive: true });
    expect(await mayHaveGitWorkTree(base, {})).toBe(true);
    expect(await mayHaveGitWorkTree(join(base, "a", "b"), {})).toBe(true);
  });

  it("finds the .git FILE a linked worktree or submodule has", async () => {
    await writeFile(join(base, ".git"), "gitdir: /elsewhere/.git/worktrees/x\n");
    expect(await mayHaveGitWorkTree(base, {})).toBe(true);
  });

  it("defers to git when the environment names the repository", async () => {
    for (const name of ["GIT_DIR", "GIT_WORK_TREE", "GIT_COMMON_DIR"]) {
      expect(await mayHaveGitWorkTree(base, { [name]: "/some/repo" })).toBe(true);
    }
  });

  it("walks the real path of a symlinked root too", async () => {
    const repo = join(base, "repo");
    await mkdir(join(repo, ".git"), { recursive: true });
    await mkdir(join(repo, "pkg"));
    const outside = join(base, "outside");
    await mkdir(outside);
    const link = join(outside, "link");
    try {
      await symlink(join(repo, "pkg"), link, "junction");
    } catch {
      return; // A host that cannot make links has nothing to judge here.
    }
    expect(await mayHaveGitWorkTree(link, {})).toBe(true);
  });

  it("starts no process itself", async () => {
    await mayHaveGitWorkTree(base, {});
    expect(spawned.args).toEqual([]);
  });
});

describe("regression: ignore matching outside a git work tree starts no git process", () => {
  let outside: string;
  beforeEach(async () => {
    outside = await mkdtemp(join(tmpdir(), "bf-nogit-spawn-"));
    spawned.args.length = 0;
  });
  afterEach(async () => {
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
