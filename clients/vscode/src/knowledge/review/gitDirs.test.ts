/**
 * `gitDirsOf` now asks through the shared, start-gated `runGit` (DEFER-G023). Its answers are unchanged: the git dirs inside a
 * repository, and undefined with NO error reported outside one ("not a repository" is an answer, not a failure).
 */

import { execFileSync, spawnSync } from "node:child_process";
import { mkdtempSync, realpathSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { gitDirsOf } from "./gitDirs";

const dirs: string[] = [];
afterEach(() => { for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true }); });
const temp = (): string => { const d = realpathSync(mkdtempSync(join(tmpdir(), "git-dirs-"))); dirs.push(d); return d; };

const hasGit = spawnSync("git", ["--version"], { stdio: "ignore" }).status === 0;

describe.runIf(hasGit)("gitDirsOf through the gated runGit", () => {
  it("regression: inside a repository it gives the git dir and the common dir", async () => {
    const root = temp();
    execFileSync("git", ["init", "-q"], { cwd: root });
    const errors: unknown[] = [];
    const dirsOf = await gitDirsOf(root, (e) => errors.push(e));
    expect(errors).toEqual([]);
    expect(dirsOf).toBeDefined();
    expect(realpathSync(dirsOf!.gitDir)).toBe(realpathSync(join(root, ".git")));
    expect(realpathSync(dirsOf!.commonDir)).toBe(realpathSync(join(root, ".git")));
  });

  it("regression: outside a repository it gives undefined and reports nothing", async () => {
    const errors: unknown[] = [];
    expect(await gitDirsOf(temp(), (e) => errors.push(e))).toBeUndefined();
    expect(errors).toEqual([]);
  });
});
