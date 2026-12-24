/**
 * The repository a measuring script reads, which may not be the one it lives in (`--repo <path>`): git, `--base`, listing and
 * reading all go to the TARGET, while the tools (tsx, run-delta's tsconfig, oxc, tree-sitter) still load from the script's own
 * repository. A relative `--repo` is resolved against the directory the user ran the command in, captured before
 * `rerunWithTsx` moves the process to `packages/code`.
 */
import { resolve } from 'node:path';
import { git as runGit } from './git.mjs';
import { listRepoFiles } from './repoFiles.mjs';

/** The env var that carries the invoking directory across the tsx re-run. */
export const INVOKED_CWD_ENV = 'BUILDERFORCE_INVOKED_CWD';

/** Records the invoking directory once (call before `rerunWithTsx`) and returns it. */
export function rememberInvokedCwd(env = process.env, cwd = process.cwd()) {
  env[INVOKED_CWD_ENV] ??= cwd;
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

/** The git pathspecs of every ecosystem's package manifest: run-delta's `SCOPE_MANIFEST_NAMES` plus `*.csproj`. */
export const manifestPathspecs = (names) => [...names, '*.csproj'].map((name) => `:(glob)**/${name}`);

/** The package manifests of `repo` (root-relative, POSIX), every ecosystem's, filtered by run-delta's `isScopeManifestPath`. */
export function listScopeManifests(repo, { names, isScopeManifestPath, skipDirs }) {
  return listRepoFiles(repo, { pathspecs: manifestPathspecs(names), skipDirs, tolerateVanished: true }).filter(isScopeManifestPath);
}
