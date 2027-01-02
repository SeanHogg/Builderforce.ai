/**
 * ONE answer to "which files of the repo does this guard read?": what git knows (tracked plus untracked-but-not-ignored),
 * so ignored worktrees, `dist` and `node_modules` are skipped for free while a new untracked copy is still caught, and the
 * shared walker over the disk where git cannot answer (no git binary, not a checkout).
 *
 * Returns repo-relative POSIX paths of REAL files (a symbolic link is never listed), in git's order or the walker's.
 */
import { dirname, relative, resolve, sep } from 'node:path';
import { collectSourceFiles } from './collectSourceFiles.mjs';
import { git } from './git.mjs';

const ALL = () => true;

/**
 * The git half: what `git ls-files -z --cached --others --exclude-standard` lists under `pathspecs` (tracked plus
 * untracked-but-not-ignored), relative to `root`, in git's order, with non-ASCII names unescaped (`-z`).
 *
 * @param {string} root
 * @param {string[]} pathspecs
 * @param {typeof git} [run] The git runner (injectable for tests; defaults to the shared wrapper).
 * @returns {string[] | undefined} `undefined` when git cannot answer here (no git binary, not a checkout).
 */
export function gitListed(root, pathspecs, run = git) {
  try {
    const listed = run(['ls-files', '-z', '--cached', '--others', '--exclude-standard', '--', ...pathspecs], {
      cwd: root,
      maxBuffer: 256 * 1024 * 1024,
      timeout: 120000,
    });
    return listed.split('\0').filter(Boolean);
  } catch (error) {
    // The two routine "git cannot answer here" cases (no git binary, not a checkout) stay quiet unless BF_REPO_FILES_DEBUG
    // is set: every guard run in a git-less tree would otherwise be noisy. Anything else (timeout, maxBuffer overflow,
    // a broken repo) is reported, then the caller walks the disk as before.
    if (!isRoutineGitAbsence(error) || process.env.BF_REPO_FILES_DEBUG) {
      process.stderr.write(`repoFiles: git ls-files failed in ${root}, walking the disk instead: ${failureReason(error)}\n`);
    }
    return undefined;
  }
}

/**
 * The same answer for a guard that walks directories itself: is this absolute path a file git lists (`gitListed`), or a
 * directory that holds one? Pass it to `createDirLister` as `keeps`. Outside `root` git is not asked: everything is kept.
 *
 * @param {string} root Absolute.
 * @param {typeof git} [run]
 * @returns {((path: string) => boolean) | undefined} `undefined` when git cannot answer here.
 */
export function gitKnown(root, run = git) {
  const listed = gitListed(root, ['.'], run);
  if (!listed) return undefined;
  // Git keeps the spelling a file was added under. Where the disk ignores case (or composes accents differently) the
  // listing there may spell it another way, and the file must not drop out of the check for that.
  const spelling = (path) => path.normalize().toLowerCase();
  const top = spelling(resolve(root));
  const known = new Set([top]);
  for (const file of listed) {
    // A nested checkout is listed as `dir/`; `resolve` drops the slash.
    for (let path = spelling(resolve(root, file)); !known.has(path); path = dirname(path)) known.add(path);
  }
  const under = top.endsWith(sep) ? top : top + sep;
  return (path) => {
    const asked = spelling(path);
    return known.has(asked) || !asked.startsWith(under);
  };
}

/** First non-empty line of `text`, or `undefined`. */
function firstLine(text) {
  return text.split('\n').map((line) => line.trim()).find(Boolean);
}

/** Why git failed: its own stderr line (`fatal: ...`) when it printed one, else the first line of the error message. */
function failureReason(error) {
  const stderr = firstLine(String(error?.stderr ?? ''));
  if (stderr) return stderr;
  return error instanceof Error ? (firstLine(error.message) ?? error.message) : String(error);
}

/** No git binary (ENOENT), or the directory is not inside a git checkout. */
function isRoutineGitAbsence(error) {
  if (error?.code === 'ENOENT') return true;
  return /not a git repository/i.test(`${error?.message ?? ''}\n${error?.stderr ?? ''}`);
}

/**
 * @param {string} root Absolute repo root; git runs there and results are relative to it.
 * @param {{
 *   pathspecs: string[],
 *   walkRoots?: string[],
 *   skipDirs?: Iterable<string>,
 *   skip?: (dirName: string, parentPath: string) => boolean,
 *   tolerateVanished?: boolean,
 *   emptyMeansUnknown?: boolean,
 * }} options
 *   `pathspecs`: what `git ls-files` is limited to. `walkRoots`: repo-relative directories the disk fallback walks
 *   (default: the whole repo). `skipDirs`: directory names the fallback never enters. `tolerateVanished`: a walk root
 *   that does not exist (a partial checkout) contributes nothing instead of throwing. `emptyMeansUnknown`: an EMPTY git
 *   listing is treated like "git cannot answer" and the disk is walked (for a caller that knows its pathspec matches
 *   something in any real checkout).
 * @returns {string[]}
 */
export function listRepoFiles(root, { pathspecs, walkRoots = ['.'], skipDirs = [], skip, tolerateVanished = false, emptyMeansUnknown = false }) {
  const listed = gitListed(root, pathspecs);
  return (
    (emptyMeansUnknown && listed?.length === 0 ? undefined : listed) ??
    walkRoots.flatMap((walkRoot) =>
      collectSourceFiles(resolve(root, walkRoot), { match: ALL, skipDirs, skip, symlinks: 'skip', tolerateVanished }).map((file) =>
        relative(root, file).split(sep).join('/'),
      ),
    )
  );
}
