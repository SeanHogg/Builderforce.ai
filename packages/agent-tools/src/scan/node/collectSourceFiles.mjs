/**
 * THE recursive file walker for every script under `scripts/`, `api/scripts/`, `frontend/scripts/` and `clients/vscode`
 * that lists files by NAME, including the tree hashes behind the build stamps (`hashTree.mjs` is a thin wrapper over it).
 * Not covered, because it finds something other than files by name: the sidecar scan in `check-source-package-graph`.
 *
 * `hashTree.walkFiles` is the ONE sorted "digest preset" of this walker (sorted, real files only, `tolerateVanished`),
 * used by `clients/vscode/buildId.mjs`, `clients/vscode/webview/buildInputs.mjs` and `scripts/ensure-linked-builds.mjs`.
 * Its source is a fixed input of the webview build stamp, so a change here rebuilds the webview.
 *
 * Returns the absolute path of every file under `dir` whose NAME `match` accepts, depth first. By default entries come
 * in `readdirSync` order (a directory's entries are visited as the filesystem lists them); `sorted` makes the order
 * deterministic.
 *
 * Options:
 *  - `match`: a RegExp or a `(name) => boolean` on the file NAME (default: `.ts` / `.tsx`);
 *  - `skipDirs`: directory NAMES never descended into (an iterable, default none). The shared `SKIP_DIRS` from
 *    `skipDirs.mjs` also answers `skips(name, parentPath)`, which this honours: `target` only beside a `Cargo.toml`,
 *    `venv` / `.venv` only with a `pyvenv.cfg`, and never `vendor`;
 *  - `skip`: a `(dirName, parentPath) => boolean` for directories `skipDirs` cannot name (default none) — pass
 *    `shouldSkipDir` from `skipDirs.mjs` for the shared rule, whose ambiguous names (`target`, `venv`) need the parent;
 *  - `missingOk`: a missing `dir` gives `[]` instead of throwing (`check-worker-size` relies on the throw to report a
 *    missing bundle; `check-layering` and `moduleImports` want the `[]`);
 *  - `allowFile`: `dir` may itself be a file, in which case the result is `[dir]` when `match` accepts its name;
 *  - `sorted`: the entries of each directory are visited in name order (UTF-16 code units), so the result is the same on
 *    every machine and filesystem. Hashes and stamps need it; set-like consumers do not;
 *  - `symlinks`: what a symbolic link is. `'include'` (default) lists it as a file when `match` accepts its name;
 *    `'skip'` ignores it (only real files are listed); `'follow'` resolves it, so a link to a directory is descended
 *    into (a link back to a directory being walked is not entered again, so a cycle ends) and a link to a file is
 *    listed. In `'include'` and `'skip'` a directory link is descended into only where the platform's `readdir` reports
 *    it as a directory (Windows does, POSIX does not). An entry that is neither a directory, a regular file nor a link
 *    (socket, FIFO, device) is never listed;
 *  - `tolerateVanished`: a directory that cannot be read because it is missing, is not a directory, or is a link loop
 *    (`ENOENT`, `ENOTDIR`, `ELOOP`), and a followed link whose target is gone, contribute nothing instead of throwing.
 *    This also covers a missing `dir` itself. Any other error (permissions, I/O) still throws;
 *  - `listDir`: reads one directory (default: `readdirSync` with file types). Pass `createDirLister().list`
 *    (`dirLister.mjs`) when one run walks overlapping trees, so each directory is read from disk once.
 */
import { existsSync, readdirSync, realpathSync, statSync } from 'node:fs';
import { basename, resolve, sep } from 'node:path';

const TS_FILE = /\.tsx?$/;
/** The error codes that mean "it is not there". */
export const VANISHED = new Set(['ENOENT', 'ENOTDIR', 'ELOOP']);

/** One directory's entries, with their types: the default `listDir`. */
export const readDir = (dir) => readdirSync(dir, { withFileTypes: true });

/** `match` for "every non-test `.ts` source": the name ends `.ts` and not `.test.ts` (`.tsx` is not accepted). */
export const isNonTestTs = (name) => name.endsWith('.ts') && !name.endsWith('.test.ts');

/**
 * @param {string} dir
 * @param {{
 *   match?: RegExp | ((name: string) => boolean),
 *   skipDirs?: Iterable<string>,
 *   skip?: (dirName: string, parentPath: string) => boolean,
 *   missingOk?: boolean,
 *   allowFile?: boolean,
 *   sorted?: boolean,
 *   symlinks?: 'include' | 'skip' | 'follow',
 *   tolerateVanished?: boolean,
 *   listDir?: (dir: string) => import('node:fs').Dirent[],
 * }} [opts]
 * @returns {string[]}
 */
export function collectSourceFiles(dir, opts = {}) {
  const { match = TS_FILE, skipDirs = [], skip, missingOk = false, allowFile = false, sorted = false, symlinks = 'include', tolerateVanished = false, listDir = readDir } = opts;
  if (missingOk && !existsSync(dir)) return [];
  const accepts = typeof match === 'function' ? match : (name) => match.test(name);
  if (allowFile && !statSync(dir).isDirectory()) return accepts(basename(dir)) ? [dir] : [];
  const skipped = new Set(skipDirs);
  // The shared `SKIP_DIRS` also carries the marker rules (`target` beside Cargo.toml, `venv` with pyvenv.cfg).
  const skipsByRule = typeof skipDirs.skips === 'function' ? (name, parent) => skipDirs.skips(name, parent) : null;
  const out = [];
  const ancestors = new Set(); // real paths of the directories being walked, so a followed link cannot loop
  /** Rethrows unless the error is a tolerated "it is not there" one. */
  const tolerate = (error) => {
    if (!(tolerateVanished && VANISHED.has(error.code))) throw error;
  };
  /** `'dir'`, `'file'` or null (not listed) for one directory entry. */
  const kindOf = (entry, full) => {
    if (entry.isDirectory()) return 'dir';
    if (entry.isFile()) return 'file';
    if (!entry.isSymbolicLink() || symlinks === 'skip') return null;
    if (symlinks === 'include') return 'file';
    try {
      const target = statSync(full);
      return target.isDirectory() ? 'dir' : target.isFile() ? 'file' : null;
    } catch (error) {
      tolerate(error);
      return null;
    }
  };
  const walk = (current) => {
    let real;
    if (symlinks === 'follow') {
      try {
        real = realpathSync(current);
      } catch (error) {
        tolerate(error);
        return;
      }
      if (ancestors.has(real)) return; // a link back up the tree: a cycle
      ancestors.add(real);
    }
    try {
      visit(current);
    } finally {
      if (real !== undefined) ancestors.delete(real);
    }
  };
  const visit = (current) => {
    let entries;
    try {
      entries = listDir(current);
    } catch (error) {
      tolerate(error);
      return;
    }
    if (sorted) entries = [...entries].sort((a, b) => (a.name < b.name ? -1 : 1));
    const here = resolve(current);
    const prefix = here.endsWith(sep) ? here : here + sep; // a drive or filesystem root already ends with one
    for (const entry of entries) {
      const full = prefix + entry.name;
      const kind = kindOf(entry, full);
      if (kind === 'dir') {
        if (!skipped.has(entry.name) && !skipsByRule?.(entry.name, current) && !skip?.(entry.name, current)) walk(full);
      } else if (kind === 'file' && accepts(entry.name)) out.push(full);
    }
  };
  walk(dir);
  return out;
}
