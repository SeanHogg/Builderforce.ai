/**
 * The `--base` of a measuring script, verified before it reaches any git command: it must name a commit in the target repo.
 * A value starting with `-` (e.g. `--output=x`) is refused outright, so it can never be read by git as an option, and the
 * lookup itself runs behind `--end-of-options`. The caller passes the returned commit sha (never the raw name) to
 * `git diff` / `git ls-tree` / `git cat-file`.
 */

/** A full commit object name (sha-1 or sha-256). */
const COMMIT_SHA = /^[0-9a-f]{40}([0-9a-f]{24})?$/;

/**
 * @param {string} base   the `--base` value (a branch, tag, sha, `HEAD~1`, ...)
 * @param {(args: string[], opts?: object) => string} git   the shared git wrapper, bound to the target repo
 * @returns {string} the commit sha `base` names
 * @throws {Error} when `base` is empty, starts with `-`, or does not name a commit
 */
export function verifiedBase(base, git) {
  if (typeof base !== 'string' || base.trim() === '') throw new Error('--base: empty; name a commit (a branch, tag or sha)');
  if (base.startsWith('-')) throw new Error(`--base ${base}: a base never starts with "-" (refused, so git cannot read it as an option)`);
  let sha;
  try {
    sha = String(git(['rev-parse', '--verify', '--quiet', '--end-of-options', `${base}^{commit}`], { trim: true })).trim();
  } catch (error) {
    throw new Error(`--base ${base}: not a commit in this repository (${error instanceof Error ? error.message.split('\n')[0] : String(error)})`);
  }
  if (!COMMIT_SHA.test(sha)) throw new Error(`--base ${base}: git rev-parse did not return a commit sha (got ${JSON.stringify(sha.slice(0, 80))})`);
  return sha;
}
