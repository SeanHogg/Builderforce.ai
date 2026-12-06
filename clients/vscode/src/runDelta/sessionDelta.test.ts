import { execSync } from "node:child_process";
import * as fs from "node:fs/promises";
import * as os from "node:os";
import * as path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { checkedBase, computeSessionDelta, resolveBaseline } from "./sessionDelta";

vi.mock("vscode", () => ({ workspace: { workspaceFolders: [] }, l10n: { t: (m: string) => m } }));
vi.mock("../git/gitChanges", () => ({ refreshPendingChanges: () => undefined, detectPendingChanges: async () => ({ total: 0, repos: [] }) }));

const dirs: string[] = [];
afterEach(async () => { for (const d of dirs.splice(0)) await fs.rm(d, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }); });

const sh = (cwd: string, cmd: string): string => execSync(cmd, { cwd, stdio: ["ignore", "pipe", "ignore"] }).toString().trim();
const write = async (root: string, rel: string, body: string): Promise<void> => {
  await fs.mkdir(path.dirname(path.join(root, rel)), { recursive: true });
  await fs.writeFile(path.join(root, rel), body);
};
const tempDir = async (): Promise<string> => {
  const dir = await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(), "bf-session-delta-")));
  dirs.push(dir);
  return dir;
};

async function repo(): Promise<string> {
  const root = await tempDir();
  sh(root, "git init -q -b main");
  sh(root, "git config user.email t@t && git config user.name t && git config core.autocrlf false");
  await write(root, "app/a.ts", "export const a = 1;\n");
  await write(root, "other/b.ts", "export const b = 1;\n");
  sh(root, "git add -A && git commit -q -m base");
  return root;
}

describe("checkedBase", () => {
  it("accepts a revision", () => {
    expect(checkedBase("HEAD~2")).toBe("HEAD~2");
    expect(checkedBase("origin/main")).toBe("origin/main");
  });

  it("regression: refuses an option, an empty base and a base holding a control character", () => {
    for (const base of ["--output=x", "-p", "", "a\nb", "a\0b"]) expect(() => checkedBase(base)).toThrow(/revision/);
  });
});

// Real `git init` and commits: slow on Windows (as in `runDelta.test.ts`).
describe("resolveBaseline", { timeout: 60_000 }, () => {
  it("regression: a folder that is not in a git repository is reported, not measured", async () => {
    await expect(resolveBaseline(await tempDir(), {})).rejects.toThrow("not inside a git repository");
  });

  it("names the base it could not resolve", async () => {
    const root = await repo();
    await expect(resolveBaseline(root, { base: "no-such-ref" })).rejects.toThrow("cannot resolve base no-such-ref");
  });

  it("resolves HEAD to a full commit id and a session run id", async () => {
    const root = await repo();
    const out = await resolveBaseline(root, {});
    expect(out.base.baseCommit).toBe(sh(root, "git rev-parse HEAD"));
    expect(out.runId).toMatch(/^session:[0-9a-f]{8}:\d+$/);
    expect(path.resolve(out.repoRoot)).toBe(root);
  });

  it("uses a run's own baseline and run id when given", async () => {
    const root = await repo();
    const out = await resolveBaseline(root, { baseline: { repo: { root, name: "r", repository: "x", files: { "a.ts": "sha256:aa" } }, runId: "run-9" } });
    expect(out.runId).toBe("run-9");
    expect(out.base.files).toEqual({ "a.ts": "sha256:aa" });
  });
});

describe("computeSessionDelta", { timeout: 60_000 }, () => {
  it("regression: from a subfolder of a repository and without paths, only that subtree is the session's", async () => {
    const root = await repo();
    await write(root, "app/a.ts", "export const a = 2;\n");
    await write(root, "other/b.ts", "export const b = 2;\n");
    const report = await computeSessionDelta(path.join(root, "app"), { analyzers: false });
    expect(report.changedFiles).toEqual(["app/a.ts"]);
    expect(path.resolve(report.repoRoot!)).toBe(root);
    expect(report.baseCommit).toBe(sh(root, "git rev-parse HEAD"));
  });

  it("keeps only the explicit paths when given", async () => {
    const root = await repo();
    await write(root, "app/a.ts", "export const a = 2;\n");
    await write(root, "other/b.ts", "export const b = 2;\n");
    const report = await computeSessionDelta(root, { analyzers: false, paths: ["other/b.ts"] });
    expect(report.changedFiles).toEqual(["other/b.ts"]);
  });

  it("regression: an aborted session delta rejects instead of measuring", async () => {
    const root = await repo();
    const abort = new AbortController();
    abort.abort(new Error("stopped"));
    await expect(computeSessionDelta(root, { analyzers: false, signal: abort.signal })).rejects.toThrow("stopped");
  });
});
