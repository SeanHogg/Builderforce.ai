import { execSync } from "node:child_process";
import * as fs from "node:fs/promises";
import * as os from "node:os";
import * as path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { fingerprintFile } from "../run/runChangeBaseline";
import { rowsAgainstBaseline, rowsAgainstCommit } from "./sessionWorkingTree";

vi.mock("vscode", () => ({ workspace: { workspaceFolders: [] }, l10n: { t: (m: string) => m } }));
vi.mock("../git/gitChanges", () => ({ refreshPendingChanges: () => undefined, detectPendingChanges: async () => ({ total: 0, repos: [] }) }));

const dirs: string[] = [];
afterEach(async () => { for (const d of dirs.splice(0)) await fs.rm(d, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }); });

const sh = (cwd: string, cmd: string): string => execSync(cmd, { cwd, stdio: ["ignore", "pipe", "ignore"] }).toString().trim();
const write = async (root: string, rel: string, body: string): Promise<void> => {
  await fs.mkdir(path.dirname(path.join(root, rel)), { recursive: true });
  await fs.writeFile(path.join(root, rel), body);
};
const scopeOf = (...files: string[]) => ({ has: (rel: string) => files.includes(rel) });
const all = { has: () => true };

/** A repository with a.ts, b.ts and kept.ts committed. */
async function repo(): Promise<{ root: string; commit: string }> {
  const root = await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(), "bf-session-")));
  dirs.push(root);
  sh(root, "git init -q -b main");
  sh(root, "git config user.email t@t && git config user.name t && git config core.autocrlf false");
  for (const f of ["a.ts", "b.ts", "kept.ts"]) await write(root, f, `export const ${f[0]} = 1;\n`);
  sh(root, "git add -A && git commit -q -m base");
  return { root, commit: sh(root, "git rev-parse HEAD") };
}

// Real `git init` and commits: slow on Windows (as in `runDelta.test.ts`).
describe("rowsAgainstCommit", { timeout: 60_000 }, () => {
  it("lists tracked changes and in-scope untracked files, attributed by presence at the base", async () => {
    const { root, commit } = await repo();
    await write(root, "a.ts", "export const a = 2;\n");
    await fs.rm(path.join(root, "b.ts"));
    await write(root, "new.ts", "export const n = 1;\n");
    const rows = await rowsAgainstCommit(root, commit, scopeOf("a.ts", "new.ts"));
    expect(rows.map((r) => [r.path, r.status, r.attribution])).toEqual([
      ["a.ts", "modified", "run-modified-existing"], ["b.ts", "deleted", "outside-run"], ["new.ts", "untracked", "run-authored"],
    ]);
    expect(rows[0]!.afterHash).toBe(await fingerprintFile(path.join(root, "a.ts")));
  });

  it("regression: an untracked file outside the session's scope is neither listed nor read", async () => {
    const { root, commit } = await repo();
    await write(root, "mine/new.ts", "export const n = 1;\n");
    await write(root, "theirs/big.ts", "export const big = 1;\n");
    const rows = await rowsAgainstCommit(root, commit, { has: (rel) => rel.startsWith("mine/") });
    expect(rows.map((r) => r.path)).toEqual(["mine/new.ts"]);
  });

  it("regression: a file removed from the index but still on disk (git rm --cached) is present, not deleted", async () => {
    const { root, commit } = await repo();
    sh(root, "git rm -q --cached kept.ts");
    const rows = await rowsAgainstCommit(root, commit, all);
    expect(rows).toEqual([expect.objectContaining({ path: "kept.ts", status: "modified", attribution: "run-modified-existing" })]);
    expect(rows[0]!.afterHash).toBeDefined();
  });

  it("regression: an aborted measurement stops reading", async () => {
    const { root, commit } = await repo();
    const abort = new AbortController();
    abort.abort(new Error("stopped"));
    await expect(rowsAgainstCommit(root, commit, all, abort.signal)).rejects.toThrow("stopped");
  });

  it("throws, naming the git command, when the base is not a commit", async () => {
    const { root } = await repo();
    await expect(rowsAgainstCommit(root, "0".repeat(40), all)).rejects.toThrow(/git diff failed/);
  });
});

describe("rowsAgainstBaseline", { timeout: 60_000 }, () => {
  it("regression: a file dirty at the run's start and untouched since is not a change; one the run changed further is", async () => {
    const { root } = await repo();
    await write(root, "a.ts", "export const a = 2;\n");
    await write(root, "b.ts", "export const b = 2;\n");
    const files = {
      "a.ts": await fingerprintFile(path.join(root, "a.ts")),
      "b.ts": await fingerprintFile(path.join(root, "b.ts")),
    };
    await write(root, "b.ts", "export const b = 3;\n");
    await write(root, "run.ts", "export const r = 1;\n");
    const rows = await rowsAgainstBaseline(root, { files }, all);
    expect(rows.map((r) => [r.path, r.attribution])).toEqual([["b.ts", "run-modified-existing"], ["run.ts", "run-authored"]]);
    expect(rows[0]!.beforeHash).toBe(files["b.ts"]);
  });

  it("marks a file outside the session's scope outside-run", async () => {
    const { root } = await repo();
    await write(root, "a.ts", "export const a = 2;\n");
    const rows = await rowsAgainstBaseline(root, { files: {} }, scopeOf());
    expect(rows.map((r) => r.attribution)).toEqual(["outside-run"]);
  });
});
