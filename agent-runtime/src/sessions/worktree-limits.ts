/** Shared by the gateway protocol schema and the session worktree git runner. */
export const GIT_COMMIT_MESSAGE_MAX_LENGTH = 2000;

/**
 * Remote names are passed to `git push` as argv; they may not start with "-" or "." so a remote
 * can never be parsed as a git option (e.g. "--force") or a relative path (e.g. "..").
 */
export const GIT_REMOTE_NAME_PATTERN = "^[A-Za-z0-9_][A-Za-z0-9._-]*$";
