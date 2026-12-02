import { resolveAgentWorkspaceDir } from "../agents/agent-scope.js";
import type { BuilderForceAgentsConfig } from "../config/config.js";
import { resolveStateDir } from "../config/paths.js";
import type { SessionWorktree } from "../config/sessions.js";
import {
  createSessionWorktree,
  removeSessionWorktree,
  resolveGitRepoRoot,
  SessionWorktreeError,
} from "../infra/session-worktree.js";
import { ErrorCodes, type ErrorShape, errorShape } from "./protocol/index.js";

/** Worktree lifecycle operations needed by sessions.patch; injectable so tests can stub git. */
export type SessionWorktreeLifecycle = {
  create: (params: { agentId: string; sessionId: string }) => Promise<SessionWorktree>;
  remove: (worktree: SessionWorktree) => Promise<void>;
};

export function createSessionWorktreeLifecycle(
  cfg: BuilderForceAgentsConfig,
): SessionWorktreeLifecycle {
  return {
    create: async ({ agentId, sessionId }) =>
      await createSessionWorktree({
        repoRoot: await resolveGitRepoRoot(resolveAgentWorkspaceDir(cfg, agentId)),
        sessionId,
        stateDir: resolveStateDir(),
      }),
    remove: async (worktree) => await removeSessionWorktree(worktree),
  };
}

/** Maps worktree failures onto gateway errors: bad input -> INVALID_REQUEST, git/runtime -> UNAVAILABLE. */
export function sessionWorktreeErrorShape(err: unknown): ErrorShape {
  if (err instanceof SessionWorktreeError) {
    return errorShape(
      err.kind === "invalid" ? ErrorCodes.INVALID_REQUEST : ErrorCodes.UNAVAILABLE,
      err.message,
    );
  }
  return errorShape(ErrorCodes.UNAVAILABLE, `git operation failed: ${String(err)}`);
}
