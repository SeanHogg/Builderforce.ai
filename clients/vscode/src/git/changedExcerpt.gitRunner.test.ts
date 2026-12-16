/**
 * The run-end excerpt's `git diff` now runs through the shared, start-gated `runGit` (DEFER-G023). Its answers are unchanged:
 * a tracked, edited file gives its diff; outside a repository the excerpt falls back to the file heads.
 */

import { execFileSync, spawnSync } from "node:child_process";
import * as fs from "node:fs/promises";
import * as os from "node:os";
import * as path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { readChangedExcerpt } from "./changedExcerpt";

const dirs: string[] = [];
afterEach(async () => { for (const d of dirs.splice(0)) await fs.rm(d, { recursive: true, force: true }); });
const temp = async (): Promise<string> => { const d = await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(), "bf-excerpt-git-"))); dirs.push(d); return d; };

const hasGit = spawnSync("git", ["--version"], { stdio: "ignore" }).status === 0;

describe.runIf(hasGit)("readChangedExcerpt through the gated runGit", () => {
  it("regression: an edited tracked file gives its git diff", async () => {
    const root = await temp();
    const git = (...args: string[]) => execFileSync("git", ["-c", "user.email=t@t", "-c", "user.name=t", "-c", "core.autocrlf=false", ...args], { cwd: root, stdio: "ignore" });
    git("init", "-q");
    await fs.writeFile(path.join(root, "a.ts"), "export const before = 1;\n", "utf8");
    git("add", ".");
    git("commit", "-q", "-m", "init");
    await fs.writeFile(path.join(root, "a.ts"), "export const after = 2;\n", "utf8");
    const excerpt = await readChangedExcerpt(root, ["a.ts"]);
    expect(excerpt).toContain("diff --git");
    expect(excerpt).toContain("+export const after = 2;");
    expect(excerpt).toContain("-export const before = 1;");
  });

  it("regression: outside a repository it falls back to the file head", async () => {
    const root = await temp();
    await fs.writeFile(path.join(root, "a.ts"), "export const only = 1;\n", "utf8");
    const excerpt = await readChangedExcerpt(root, ["a.ts"]);
    expect(excerpt).toContain("## a.ts");
    expect(excerpt).not.toContain("diff --git");
  });
});
