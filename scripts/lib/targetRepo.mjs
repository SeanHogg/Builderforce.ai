/**
 * The repository a measuring script reads, which may not be the one it lives in (`--repo <path>`): git, `--base`, listing and
 * reading all go to the TARGET, while the tools (tsx, the agent-tools tsconfig, oxc, tree-sitter) still load from the script's own
 * repository. A relative `--repo` is resolved against the directory the user ran the command in, captured before
 * `rerunWithTsx` moves the process to `packages/code`.
 */
import { resolve } from 'node:path';
// The registry is pure data with no imports, so it loads as plain (type-stripped) TypeScript before and after the tsx re-run.
import { SCOPE_MANIFEST_GLOBS } from '../../packages/code/src/walk/ecosystems.ts';
import { git as runGit } from './git.mjs';
import { listRepoFiles } from './repoFiles.mjs';

/** The env var that carries the invoking directory across the tsx re-run. */
export const INVOKED_CWD_ENV = 'BUILDERFORCE_INVOKED_CWD';

/** The pid of the process that recorded {@link INVOKED_CWD_ENV}: the stamp a tsx re-run checks against its parent. */
export const INVOKED_CWD_PID_ENV = 'BUILDERFORCE_INVOKED_CWD_PID';

/**
 * Records the invoking directory (call before `rerunWithTsx`) and returns it. The FIRST run always records its own cwd (a value
 * inherited from a parent process never wins); the tsx re-run (`BUILDERFORCE_TSX=1`, set by `rerunWithTsx`) reads what it recorded.
 * The recorded value is stamped with the recording pid: it is trusted only by the process that recorded it or by its direct child
 * (`rerunWithTsx` spawns the re-run itself, so the child's `ppid` is the recorder). An inherited `BUILDERFORCE_TSX=1` with a
 * grandparent's value (any other stamp, or none) records this process's own cwd instead.
 */
export function rememberInvokedCwd(env = process.env, cwd = process.cwd(), pid = process.pid, ppid = process.ppid) {
  const stamp = env[INVOKED_CWD_PID_ENV];
  const trusted = env.BUILDERFORCE_TSX === '1' && env[INVOKED_CWD_ENV] !== undefined && (stamp === String(ppid) || stamp === String(pid));
  if (!trusted) {
    env[INVOKED_CWD_ENV] = cwd;
    env[INVOKED_CWD_PID_ENV] = String(pid);
  }
  return env[INVOKED_CWD_ENV];
}

/**
 * The top level of the git checkout `--repo` names (resolved against `invokedCwd`), or `toolRepo` when none is given. Throws
 * when the path is not inside a git checkout: measuring a non-repository is a failure, never a silent fallback.
 */
export function resolveTargetRepo(repoArg, { invokedCwd, toolRepo, git = runGit }) {
  if (!repoArg) return toolRepo;
  const dir = resolve(invokedCwd, repoArg);
  try {
    return resolve(String(git(['rev-parse', '--show-toplevel'], { cwd: dir, trim: true })).trim());
  } catch (error) {
    throw new Error(`--repo ${repoArg}: ${dir} is not inside a git checkout (${error instanceof Error ? error.message.split('\n')[0] : String(error)})`);
  }
}

/**
 * The git pathspecs of every ecosystem's package manifest: the exact `names` (run-delta's `SCOPE_MANIFEST_NAMES`) plus the
 * pattern manifests' `globs` (default: the ecosystem registry's `SCOPE_MANIFEST_GLOBS`, `*.csproj`). With `caseInsensitiveGlobs`
 * the pattern globs are `:(glob,icase)` pathspecs, so git lists `App.CSPROJ` as the registry's `/i` pattern matches it; exact
 * names stay case-sensitive (`package.json` is the only spelling its tool reads).
 * @param {readonly string[]} names
 * @param {readonly string[]} [globs]
 * @param {{ caseInsensitiveGlobs?: boolean }} [options]
 */
export const manifestPathspecs = (names, globs = SCOPE_MANIFEST_GLOBS, { caseInsensitiveGlobs = false } = {}) => [
  ...names.map((name) => `:(glob)**/${name}`),
  ...globs.map((glob) => `:(${caseInsensitiveGlobs ? 'glob,icase' : 'glob'})**/${glob}`),
];

/** The package manifests of `repo` (root-relative, POSIX), every ecosystem's, filtered by run-delta's `isScopeManifestPath`. */
export function listScopeManifests(repo, { names, isScopeManifestPath, skipDirs }) {
  const pathspecs = manifestPathspecs(names, SCOPE_MANIFEST_GLOBS, { caseInsensitiveGlobs: true });
  return listRepoFiles(repo, { pathspecs, skipDirs, tolerateVanished: true }).filter(isScopeManifestPath);
}
