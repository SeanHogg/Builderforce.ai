/**
 * A directory listing that reads each directory once, for a short-lived run whose walks overlap (`listDir` in
 * `collectSourceFiles.mjs`). It answers from the first read, so it does not see files created after it.
 */
import { existsSync, statSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { readDir, VANISHED } from './collectSourceFiles.mjs';

/** What a listing fails with when the path names no directory: it is not there, or no file system could hold it. */
const NO_SUCH_DIR = new Set([...VANISHED, 'ENAMETOOLONG', 'EINVAL']);

/**
 * @param {{ keeps?: (path: string) => boolean }} [options] `keeps`: which files and directories there are for this run, by
 *   absolute path (`gitKnown` in `repoFiles.mjs`). Default: everything on the disk.
 * @returns {{ list: (dir: string) => import('node:fs').Dirent[], listAll: (dir: string) => import('node:fs').Dirent[], isFile: (path: string) => boolean }}
 *   `listAll` is the disk's own listing, whatever `keeps` says, off the same read. Both lists throw what `readdirSync`
 *   throws, and name the directory. `isFile` is `existsSync(path) && statSync(path).isFile()` asked of `list`: the disk
 *   is asked again only for a link, or a name spelled in another case (the same file on Windows and macOS, a different
 *   one on Linux) or outside ASCII. A directory that exists but cannot be read throws, because "no such file" would be
 *   a guess.
 */
export function createDirLister({ keeps } = {}) {
  /** @type {Map<string, import('node:fs').Dirent[]>} */
  const listings = new Map();
  /** @type {Map<string, import('node:fs').Dirent[]>} */
  const kept = new Map();
  /** @type {Map<string, { exact: Map<string, import('node:fs').Dirent>, folded: Set<string> } | null>} null: no such directory. */
  const indexes = new Map();

  const listAll = (dir) => {
    let entries = listings.get(dir);
    if (!entries) {
      try {
        entries = readDir(dir);
      } catch (error) {
        throw Object.assign(new Error(`could not list the directory ${dir}: ${error.message}`, { cause: error }), { code: error.code });
      }
      listings.set(dir, entries);
    }
    return entries;
  };
  const list = (dir) => {
    if (!keeps) return listAll(dir);
    let entries = kept.get(dir);
    if (!entries) {
      entries = listAll(dir).filter((entry) => keeps(join(dir, entry.name)));
      kept.set(dir, entries);
    }
    return entries;
  };
  const mayHold = (index, name) => index.folded.has(name.toLowerCase()) || /[^\x20-\x7e]/.test(name);
  const indexOf = (dir) => {
    let index = indexes.get(dir);
    if (index !== undefined) return index;
    const above = indexes.get(dirname(dir));
    if (above && !mayHold(above, basename(dir))) index = null; // its parent was read and has no such entry
    else {
      try {
        const entries = list(dir);
        index = { exact: new Map(entries.map((entry) => [entry.name, entry])), folded: new Set(entries.map((entry) => entry.name.toLowerCase())) };
      } catch (error) {
        if (!NO_SUCH_DIR.has(error.code)) throw error;
        index = null;
      }
    }
    indexes.set(dir, index);
    return index;
  };
  const isFile = (path) => {
    if (path.includes('\0')) return false; // no file has such a name, and `readdirSync` rejects it as an argument
    const index = indexOf(dirname(path));
    if (!index) return false;
    const name = basename(path);
    const entry = index.exact.get(name);
    if (entry?.isFile()) return true;
    if (entry?.isDirectory() || !mayHold(index, name)) return false;
    return existsSync(path) && statSync(path).isFile();
  };
  return { list, listAll, isFile };
}
