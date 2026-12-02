import { beforeEach, describe, expect, it, vi } from "vitest";
import type { SessionEntry } from "../../config/sessions.js";
import { ErrorCodes } from "../protocol/index.js";

vi.mock("../session-utils.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../session-utils.js")>()),
  loadSessionEntry: vi.fn(),
}));

vi.mock("../../infra/session-worktree.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../infra/session-worktree.js")>()),
  diffSessionWorktree: vi.fn(),
  commitAndPushSessionWorktree: vi.fn(),
}));

import {
  commitAndPushSessionWorktree,
  diffSessionWorktree,
  SessionWorktreeError,
} from "../../infra/session-worktree.js";
import { handleGatewayRequest } from "../server-methods.js";
import { loadSessionEntry } from "../session-utils.js";
import { gitHandlers } from "./git.js";

type RespondCall = [boolean, unknown?, { code: string; message: string }?];

const SESSION_KEY = "agent:main:main";
const WORKTREE = {
  path: "/state/worktrees/sess-1",
  branch: "bf/sess-1",
  baseSha: "a".repeat(40),
  repoRoot: "/repo",
};

function mockSessionEntry(entry: SessionEntry | undefined) {
  vi.mocked(loadSessionEntry).mockReturnValue({
    entry,
    canonicalKey: SESSION_KEY,
  } as ReturnType<typeof loadSessionEntry>);
}

type GitMethod = "git.diff" | "git.commitPush";

async function invokeHandler(method: GitMethod, params: Record<string, unknown>) {
  const respond = vi.fn();
  await gitHandlers[method]({
    params,
    respond: respond as never,
    context: {} as never,
    client: null,
    req: { type: "req", id: "req-1", method },
    isWebchatConnect: () => false,
  });
  return respond.mock.calls[0] as RespondCall | undefined;
}

async function invokeWithScopes(
  method: GitMethod,
  params: Record<string, unknown>,
  scopes: string[],
) {
  const respond = vi.fn();
  await handleGatewayRequest({
    req: { type: "req", id: "req-1", method, params },
    respond: respond as never,
    context: {} as never,
    client: { connect: { role: "operator", scopes } as never },
    isWebchatConnect: () => false,
  });
  return respond.mock.calls[0] as RespondCall | undefined;
}

describe("git gateway methods", () => {
  beforeEach(() => {
    vi.mocked(loadSessionEntry).mockReset();
    vi.mocked(diffSessionWorktree).mockReset();
    vi.mocked(commitAndPushSessionWorktree).mockReset();
    mockSessionEntry({ sessionId: "sess-1", updatedAt: 1, worktree: WORKTREE });
    vi.mocked(diffSessionWorktree).mockResolvedValue({ diff: "", files: [], truncated: false });
    vi.mocked(commitAndPushSessionWorktree).mockResolvedValue({
      sha: "b".repeat(40),
      branch: WORKTREE.branch,
      pushed: true,
    });
  });

  it("rejects git.diff when the session has no worktree", async () => {
    mockSessionEntry({ sessionId: "sess-1", updatedAt: 1 });
    const call = await invokeHandler("git.diff", { key: SESSION_KEY });
    expect(call?.[0]).toBe(false);
    expect(call?.[2]?.code).toBe(ErrorCodes.INVALID_REQUEST);
    expect(call?.[2]?.message).toContain("has no worktree");
    expect(diffSessionWorktree).not.toHaveBeenCalled();
  });

  it("rejects git.commitPush when the session has no worktree", async () => {
    mockSessionEntry(undefined);
    const call = await invokeHandler("git.commitPush", { key: SESSION_KEY, message: "msg" });
    expect(call?.[0]).toBe(false);
    expect(call?.[2]?.code).toBe(ErrorCodes.INVALID_REQUEST);
    expect(commitAndPushSessionWorktree).not.toHaveBeenCalled();
  });

  it("rejects client-supplied paths", async () => {
    const call = await invokeHandler("git.diff", { key: SESSION_KEY, path: "/etc" });
    expect(call?.[0]).toBe(false);
    expect(call?.[2]?.message).toContain("unexpected property 'path'");
  });

  it("rejects option-like remotes at the schema", async () => {
    const call = await invokeHandler("git.commitPush", {
      key: SESSION_KEY,
      message: "msg",
      remote: "--force",
    });
    expect(call?.[0]).toBe(false);
    expect(call?.[2]?.code).toBe(ErrorCodes.INVALID_REQUEST);
    expect(commitAndPushSessionWorktree).not.toHaveBeenCalled();
  });

  it("diffs the stored worktree", async () => {
    const call = await invokeHandler("git.diff", { key: SESSION_KEY });
    expect(call?.[0]).toBe(true);
    expect(diffSessionWorktree).toHaveBeenCalledWith(WORKTREE);
    expect(call?.[1]).toMatchObject({ ok: true, key: SESSION_KEY, truncated: false });
  });

  it("maps a rejected push to UNAVAILABLE", async () => {
    vi.mocked(commitAndPushSessionWorktree).mockRejectedValueOnce(
      new SessionWorktreeError("unavailable", "git push failed: rejected"),
    );
    const call = await invokeHandler("git.commitPush", { key: SESSION_KEY, message: "msg" });
    expect(call?.[0]).toBe(false);
    expect(call?.[2]?.code).toBe(ErrorCodes.UNAVAILABLE);
    expect(call?.[2]?.message).toBe("git push failed: rejected");
  });

  it("allows git.diff with operator.read", async () => {
    const call = await invokeWithScopes("git.diff", { key: SESSION_KEY }, ["operator.read"]);
    expect(call?.[0]).toBe(true);
  });

  it("denies git.commitPush with only operator.read", async () => {
    const call = await invokeWithScopes(
      "git.commitPush",
      { key: SESSION_KEY, message: "msg" },
      ["operator.read"],
    );
    expect(call?.[0]).toBe(false);
    expect(call?.[2]?.message).toBe("missing scope: operator.write");
    expect(commitAndPushSessionWorktree).not.toHaveBeenCalled();
  });

  it("allows git.commitPush with operator.write", async () => {
    const call = await invokeWithScopes(
      "git.commitPush",
      { key: SESSION_KEY, message: "msg" },
      ["operator.write"],
    );
    expect(call?.[0]).toBe(true);
    expect(commitAndPushSessionWorktree).toHaveBeenCalledWith(WORKTREE, {
      message: "msg",
      remote: undefined,
    });
  });
});
