import type { SessionWorktree } from "../../config/sessions.js";
import { commitAndPushSessionWorktree, diffSessionWorktree } from "../../infra/session-worktree.js";
import {
  ErrorCodes,
  errorShape,
  validateGitCommitPushParams,
  validateGitDiffParams,
} from "../protocol/index.js";
import { sessionWorktreeErrorShape } from "../session-worktree-ops.js";
import { loadSessionEntry } from "../session-utils.js";
import { requireSessionKey } from "./sessions.js";
import type { GatewayRequestHandlers, RespondFn } from "./types.js";
import { assertValidParams } from "./validation.js";

/**
 * Resolves the session's worktree from the stored entry. Clients never send a path, so git
 * can only ever run inside a worktree the gateway itself created.
 */
function resolveSessionWorktree(
  key: string,
  respond: RespondFn,
): { canonicalKey: string; worktree: SessionWorktree } | null {
  const { entry, canonicalKey } = loadSessionEntry(key);
  if (!entry?.worktree) {
    respond(
      false,
      undefined,
      errorShape(
        ErrorCodes.INVALID_REQUEST,
        `session ${key} has no worktree (patch it with workspace="worktree" first)`,
      ),
    );
    return null;
  }
  return { canonicalKey, worktree: entry.worktree };
}

export const gitHandlers: GatewayRequestHandlers = {
  "git.diff": async ({ params, respond }) => {
    if (!assertValidParams(params, validateGitDiffParams, "git.diff", respond)) {
      return;
    }
    const key = requireSessionKey(params.key, respond);
    if (!key) {
      return;
    }
    const resolved = resolveSessionWorktree(key, respond);
    if (!resolved) {
      return;
    }
    try {
      const result = await diffSessionWorktree(resolved.worktree);
      respond(true, { ok: true, key: resolved.canonicalKey, ...result }, undefined);
    } catch (err) {
      respond(false, undefined, sessionWorktreeErrorShape(err));
    }
  },
  "git.commitPush": async ({ params, respond }) => {
    if (!assertValidParams(params, validateGitCommitPushParams, "git.commitPush", respond)) {
      return;
    }
    const key = requireSessionKey(params.key, respond);
    if (!key) {
      return;
    }
    const resolved = resolveSessionWorktree(key, respond);
    if (!resolved) {
      return;
    }
    try {
      const result = await commitAndPushSessionWorktree(resolved.worktree, {
        message: params.message,
        remote: params.remote,
      });
      respond(true, { ok: true, key: resolved.canonicalKey, ...result }, undefined);
    } catch (err) {
      respond(false, undefined, sessionWorktreeErrorShape(err));
    }
  },
};
