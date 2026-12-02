import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { SessionWorktree } from "../config/sessions.js";
import { GIT_COMMIT_MESSAGE_MAX_LENGTH } from "../sessions/worktree-limits.js";
import {
  commitAndPushSessionWorktree,
  createSessionWorktree,
  diffSessionWorktree,
  removeSessionWorktree,
  resolveGitRepoRoot,
  resolveSessionWorktreeBranch,
  resolveSessionWorktreePath,
  type RunCommand,
  SESSION_WORKTREE_DIFF_MAX_BYTES,
  SessionWorktreeError,
} from "./session-worktree.js";

type GitResult = Awaited<ReturnType<RunCommand>>;

const SHA = "a".repeat(40);
const SESSION_ID = "123e4567-e89b-12d3-a456-426614174000";
const REPO_ROOT = path.resolve("/repo");
const STATE_DIR = path.resolve("/state");
const CREATE_PARAMS = { repoRoot: REPO_ROOT, sessionId: SESSION_ID, stateDir: STATE_DIR };

/** Stubs git; `handler` receives the args after `git -C <dir>` and may override the result. */
function stubRun(handler: (args: string[]) => Partial<GitResult> | undefined = () => undefined) {
  return vi.fn<RunCommand>(async (argv) => ({
    stdout: "",
    stderr: "",
    code: 0,
    ...handler(argv.slice(3)),
  }));
}

function argvOf(run: ReturnType<typeof stubRun>): string[][] {
  return run.mock.calls.map(([argv]) => argv);
}

function makeWorktree(overrides: Partial<SessionWorktree> = {}): SessionWorktree {
  return {
    path: path.join(STATE_DIR, "worktrees", SESSION_ID),
    branch: "bf/123e4567-e89",
    baseSha: SHA,
    repoRoot: REPO_ROOT,
    ...overrides,
  };
}

async function expectWorktreeError(
  promise: Promise<unknown>,
  kind: SessionWorktreeError["kind"],
  message: string | RegExp,
) {
  const err = await promise.then(
    () => undefined,
    (e: unknown) => e,
  );
  expect(err).toBeInstanceOf(SessionWorktreeError);
  expect((err as SessionWorktreeError).kind).toBe(kind);
  expect((err as SessionWorktreeError).message).toMatch(message);
}

describe("resolveGitRepoRoot", () => {
  it("returns the repository top-level directory", async () => {
    const run = stubRun(() => ({ stdout: "/repo\n" }));
    await expect(resolveGitRepoRoot("/repo/sub", run)).resolves.toBe(REPO_ROOT);
    expect(argvOf(run)).toEqual([["git", "-C", "/repo/sub", "rev-parse", "--show-toplevel"]]);
  });

  it("rejects directories outside a git repository", async () => {
    const run = stubRun(() => ({ code: 128, stderr: "fatal: not a git repository" }));
    await expectWorktreeError(
      resolveGitRepoRoot("/tmp/plain", run),
      "invalid",
      "workspace is not a git repository",
    );
  });
});

describe("session worktree naming", () => {
  it("places the worktree under <stateDir>/worktrees", () => {
    expect(resolveSessionWorktreePath(STATE_DIR, SESSION_ID)).toBe(
      path.join(STATE_DIR, "worktrees", SESSION_ID),
    );
  });

  it("strips path traversal and separators from the session id", () => {
    const resolved = resolveSessionWorktreePath(STATE_DIR, "../../etc/pa ss!wd");
    expect(resolved).toBe(path.join(STATE_DIR, "worktrees", "etcpasswd"));
    expect(resolveSessionWorktreeBranch("../../etc/pa ss!wd")).toBe("bf/etcpasswd");
  });

  it("limits the branch id to 12 sanitised characters", () => {
    expect(resolveSessionWorktreeBranch(SESSION_ID)).toBe("bf/123e4567-e89");
  });

  it("rejects session ids with no usable characters", () => {
    expect(() => resolveSessionWorktreePath(STATE_DIR, "../..")).toThrow(SessionWorktreeError);
  });
});

describe("createSessionWorktree", () => {
  it("creates a branch worktree from HEAD with exact argv", async () => {
    const run = stubRun((args) => {
      if (args[0] === "rev-parse" && args[1] === "HEAD") {
        return { stdout: `${SHA}\n` };
      }
      if (args[0] === "rev-parse" && args[1] === "--verify") {
        return { code: 1 };
      }
      return undefined;
    });
    const worktree = await createSessionWorktree({ ...CREATE_PARAMS, run });
    const worktreePath = path.join(STATE_DIR, "worktrees", SESSION_ID);
    expect(worktree).toEqual({
      path: worktreePath,
      branch: "bf/123e4567-e89",
      baseSha: SHA,
      repoRoot: REPO_ROOT,
    });
    expect(argvOf(run)).toEqual([
      ["git", "-C", REPO_ROOT, "rev-parse", "HEAD"],
      ["git", "-C", REPO_ROOT, "rev-parse", "--verify", "--quiet", "refs/heads/bf/123e4567-e89"],
      ["git", "-C", REPO_ROOT, "worktree", "add", "-b", "bf/123e4567-e89", worktreePath, SHA],
    ]);
    expect(run.mock.calls[0]?.[1]).toMatchObject({ env: { GIT_TERMINAL_PROMPT: "0" } });
  });

  it("appends a random suffix once when the branch already exists", async () => {
    let verifyCalls = 0;
    const run = stubRun((args) => {
      if (args[1] === "HEAD") {
        return { stdout: SHA };
      }
      if (args[1] === "--verify") {
        verifyCalls += 1;
        return { code: verifyCalls === 1 ? 0 : 1 };
      }
      return undefined;
    });
    const worktree = await createSessionWorktree({ ...CREATE_PARAMS, run });
    expect(worktree.branch).toMatch(/^bf\/123e4567-e89-[0-9a-f]{4}$/);
  });

  it("fails when the suffixed branch also exists", async () => {
    const run = stubRun((args) => (args[1] === "HEAD" ? { stdout: SHA } : { code: 0 }));
    await expectWorktreeError(
      createSessionWorktree({ ...CREATE_PARAMS, run }),
      "invalid",
      /git branch already exists/,
    );
    expect(argvOf(run).some((argv) => argv.includes("worktree"))).toBe(false);
  });

  it("surfaces git stderr when worktree add fails", async () => {
    const run = stubRun((args) => {
      if (args[1] === "HEAD") {
        return { stdout: SHA };
      }
      if (args[1] === "--verify") {
        return { code: 1 };
      }
      return { code: 128, stderr: "fatal: already exists" };
    });
    await expectWorktreeError(
      createSessionWorktree({ ...CREATE_PARAMS, run }),
      "unavailable",
      "git worktree add failed: fatal: already exists",
    );
  });
});

describe("removeSessionWorktree", () => {
  const tempDirs: string[] = [];
  afterEach(() => {
    for (const dir of tempDirs.splice(0)) {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it("force-removes an existing worktree directory", async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "bf-worktree-"));
    tempDirs.push(dir);
    const run = stubRun();
    await removeSessionWorktree(makeWorktree({ path: dir }), run);
    expect(argvOf(run)).toEqual([["git", "-C", REPO_ROOT, "worktree", "remove", "--force", dir]]);
  });

  it("prunes git bookkeeping when the directory is already gone", async () => {
    const run = stubRun();
    await removeSessionWorktree(
      makeWorktree({ path: path.join(os.tmpdir(), "bf-worktree-missing-dir") }),
      run,
    );
    expect(argvOf(run)).toEqual([["git", "-C", REPO_ROOT, "worktree", "prune"]]);
  });
});

describe("diffSessionWorktree", () => {
  it("diffs against the base sha and lists changed and untracked files", async () => {
    const worktree = makeWorktree();
    const run = stubRun((args) => {
      if (args[0] === "diff" && args[1] === "--name-only") {
        return { stdout: "src/b.ts\nsrc/a.ts\n" };
      }
      if (args[0] === "diff" && args[1] === "--no-index") {
        // `git diff --no-index` exits 1 when the files differ.
        return { stdout: "diff --git a/src/new.ts b/src/new.ts\nnew file mode 100644\n", code: 1 };
      }
      if (args[0] === "diff") {
        return { stdout: "diff --git a/src/a.ts b/src/a.ts\n" };
      }
      if (args[0] === "ls-files") {
        return { stdout: "src/new.ts\nsrc/a.ts\n" };
      }
      return undefined;
    });
    const result = await diffSessionWorktree(worktree, run);
    expect(result).toEqual({
      diff:
        "diff --git a/src/a.ts b/src/a.ts\n" +
        "diff --git a/src/new.ts b/src/new.ts\nnew file mode 100644\n" +
        "diff --git a/src/new.ts b/src/new.ts\nnew file mode 100644\n",
      files: ["src/a.ts", "src/b.ts", "src/new.ts"],
      truncated: false,
    });
    expect(argvOf(run)).toEqual([
      ["git", "-C", worktree.path, "diff", SHA, "--"],
      ["git", "-C", worktree.path, "diff", "--name-only", SHA, "--"],
      ["git", "-C", worktree.path, "ls-files", "--others", "--exclude-standard"],
      ["git", "-C", worktree.path, "diff", "--no-index", "--", "/dev/null", "src/new.ts"],
      ["git", "-C", worktree.path, "diff", "--no-index", "--", "/dev/null", "src/a.ts"],
    ]);
  });

  it("caps the diff at 512 KB and flags truncation", async () => {
    const run = stubRun((args) =>
      args[0] === "diff" && args[1] !== "--name-only"
        ? { stdout: "x".repeat(SESSION_WORKTREE_DIFF_MAX_BYTES + 10) }
        : undefined,
    );
    const result = await diffSessionWorktree(makeWorktree(), run);
    expect(result.truncated).toBe(true);
    expect(Buffer.byteLength(result.diff)).toBe(SESSION_WORKTREE_DIFF_MAX_BYTES);
  });

  it("refuses a stored base sha that is not a commit hash", async () => {
    const run = stubRun();
    await expectWorktreeError(
      diffSessionWorktree(makeWorktree({ baseSha: "--output=/etc/passwd" }), run),
      "invalid",
      /invalid git commit sha/,
    );
    expect(run).not.toHaveBeenCalled();
  });
});

describe("commitAndPushSessionWorktree", () => {
  const worktree = makeWorktree();

  function dirtyRepoRun(
    overrides: (args: string[]) => Partial<GitResult> | undefined = () => undefined,
  ) {
    return stubRun((args) => {
      const override = overrides(args);
      if (override) {
        return override;
      }
      if (args[0] === "status") {
        return { stdout: " M src/a.ts\n?? src/new.ts\n" };
      }
      if (args[0] === "remote") {
        return { stdout: "origin\nupstream\n" };
      }
      if (args[0] === "rev-parse") {
        return { stdout: `${"b".repeat(40)}\n` };
      }
      return undefined;
    });
  }

  it("stages, commits and pushes with the message as a single argv element", async () => {
    const run = dirtyRepoRun();
    const message = 'fix: handle "quotes"; rm -rf / && $(whoami)';
    const result = await commitAndPushSessionWorktree(worktree, { message }, run);
    expect(result).toEqual({ sha: "b".repeat(40), branch: worktree.branch, pushed: true });
    expect(argvOf(run)).toEqual([
      ["git", "-C", worktree.path, "status", "--porcelain"],
      ["git", "-C", worktree.path, "remote"],
      ["git", "-C", worktree.path, "add", "-A"],
      ["git", "-C", worktree.path, "commit", "-m", message],
      ["git", "-C", worktree.path, "rev-parse", "HEAD"],
      ["git", "-C", worktree.path, "push", "-u", "origin", worktree.branch],
    ]);
  });

  it("pushes to a named remote", async () => {
    const run = dirtyRepoRun();
    await commitAndPushSessionWorktree(worktree, { message: "msg", remote: "upstream" }, run);
    expect(argvOf(run).at(-1)).toEqual([
      "git",
      "-C",
      worktree.path,
      "push",
      "-u",
      "upstream",
      worktree.branch,
    ]);
  });

  it("returns pushed=false without committing when the branch is untouched", async () => {
    const run = dirtyRepoRun((args) => {
      if (args[0] === "status") {
        return { stdout: "" };
      }
      return args[0] === "rev-parse" ? { stdout: `${SHA}\n` } : undefined;
    });
    const result = await commitAndPushSessionWorktree(worktree, { message: "msg" }, run);
    expect(result).toEqual({ sha: SHA, branch: worktree.branch, pushed: false });
    expect(argvOf(run).map((argv) => argv[3])).toEqual(["status", "rev-parse"]);
  });

  it("pushes the agent's own commits when the tree is clean", async () => {
    const run = dirtyRepoRun((args) => (args[0] === "status" ? { stdout: "" } : undefined));
    const result = await commitAndPushSessionWorktree(worktree, { message: "msg" }, run);
    expect(result).toEqual({ sha: "b".repeat(40), branch: worktree.branch, pushed: true });
    expect(argvOf(run).map((argv) => argv[3])).toEqual(["status", "rev-parse", "remote", "rev-parse", "push"]);
  });

  it("reports a rejected push with truncated git stderr", async () => {
    const stderr = `! [rejected] non-fast-forward ${"x".repeat(5000)}`;
    const run = dirtyRepoRun((args) => (args[0] === "push" ? { code: 1, stderr } : undefined));
    const err = await commitAndPushSessionWorktree(worktree, { message: "msg" }, run).then(
      () => undefined,
      (e: unknown) => e as SessionWorktreeError,
    );
    expect(err).toBeInstanceOf(SessionWorktreeError);
    expect(err?.kind).toBe("unavailable");
    expect(err?.message).toContain("git push failed: ! [rejected] non-fast-forward");
    expect(err?.message.length).toBeLessThan(1100);
  });

  it.each([
    ["an option-like remote", { message: "msg", remote: "--force" }, /invalid git remote name/],
    ["a path-like remote", { message: "msg", remote: "../other" }, /invalid git remote name/],
    ["an empty message", { message: "   " }, /commit message is required/],
    ["a NUL in the message", { message: "a\0b" }, /NUL/],
    [
      "an overlong message",
      { message: "m".repeat(GIT_COMMIT_MESSAGE_MAX_LENGTH + 1) },
      /commit message too long/,
    ],
  ])("rejects %s before running git", async (_label, params, message) => {
    const run = dirtyRepoRun();
    await expectWorktreeError(commitAndPushSessionWorktree(worktree, params, run), "invalid", message);
    expect(run).not.toHaveBeenCalled();
  });

  it("rejects remotes that are not configured", async () => {
    const run = dirtyRepoRun();
    await expectWorktreeError(
      commitAndPushSessionWorktree(worktree, { message: "msg", remote: "evil" }, run),
      "invalid",
      "unknown git remote: evil",
    );
    expect(argvOf(run).some((argv) => argv[3] === "commit")).toBe(false);
  });
});
