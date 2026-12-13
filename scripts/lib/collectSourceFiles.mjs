/**
 * THE recursive file walker for the guards under `scripts/`, `api/scripts/` and `frontend/scripts/` that list files by
 * NAME. Walkers that follow symlinks, tolerate entries vanishing mid-walk, sort their entries, return relative keys, or
 * discover directories rather than files (`check-source-text`, `check-entity-id-parsing`,
 * `check-single-tool-classifier`, `hashTree`, `check-pinned-deps`, the sidecar scan in `check-source-package-graph`,
 * `vendor-bfi-web`) keep their own, because those semantics are not options here.
 *
 * Returns the absolute path of every file under `dir` whose NAME `match` accepts, in `readdirSync` order, depth first.
 * ORDER: no caller depends on it (every one either sorts what it reports, aggregates into a set / map, or only passes
 * or fails on the whole set), so there is exactly one order and no option for it.
 *
 * Options:
 *  - `match`: a RegExp or a `(name) => boolean` on the file NAME (default: `.ts` / `.tsx`);
 *  - `skipDirs`: directory NAMES never descended into (an iterable, default none);
 *  - `skip`: a `(dirName) => boolean` for directories `skipDirs` cannot name (default none);
 *  - `missingOk`: a missing `dir` gives `[]` instead of throwing (`check-worker-size` relies on the throw to report a
 *    missing bundle; `check-layering` and `moduleImports` want the `[]`);
 *  - `allowFile`: `dir` may itself be a file, in which case the result is `[dir]` when `match` accepts its name.
 *
 * A directory symlink is NOT followed (Dirent semantics), as in every walker this replaced that used `withFileTypes`.
 */
import { existsSync, readdirSync, statSync } from 'node:fs';
import { basename, resolve } from 'node:path';

const TS_FILE = /\.tsx?$/;

/**
 * @param {string} dir
 * @param {{
 *   match?: RegExp | ((name: string) => boolean),
 *   skipDirs?: Iterable<string>,
 *   skip?: (dirName: string) => boolean,
 *   missingOk?: boolean,
 *   allowFile?: boolean,
 * }} [opts]
 * @returns {string[]}
 */
export function collectSourceFiles(dir, opts = {}) {
  const { match = TS_FILE, skipDirs = [], skip, missingOk = false, allowFile = false } = opts;
  if (missingOk && !existsSync(dir)) return [];
  const accepts = typeof match === 'function' ? match : (name) => match.test(name);
  if (allowFile && !statSync(dir).isDirectory()) return accepts(basename(dir)) ? [dir] : [];
  const skipped = new Set(skipDirs);
  const out = [];
  const walk = (current) => {
    for (const entry of readdirSync(current, { withFileTypes: true })) {
      const full = resolve(current, entry.name);
      if (entry.isDirectory()) {
        if (!skipped.has(entry.name) && !skip?.(entry.name)) walk(full);
      } else if (accepts(entry.name)) out.push(full);
    }
  };
  walk(dir);
  return out;
}
