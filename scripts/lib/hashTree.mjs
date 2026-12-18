/**
 * The ONE tree walk and file hash behind every "did these inputs change?" digest here:
 * `clients/vscode/buildId.mjs` (the build id), `scripts/ensure-linked-builds.mjs` (the linked
 * packages' dist stamps) and `clients/vscode/webview/buildInputs.mjs` (the webview build stamp).
 * Each keeps its own digest FORMAT (changing one would invalidate its stamps for no reason); what
 * they share is how files are found and read.
 *
 * `walkFiles` below is the ONE sorted "digest preset" of `collectSourceFiles` (sorted, real files only, a vanished
 * directory yields nothing) used by `buildId.mjs`, `webview/buildInputs.mjs` and `ensure-linked-builds.mjs`.
 */
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { collectSourceFiles } from './collectSourceFiles.mjs';

/** The ONE test-file name rule: `x.test.ts`, `x.spec.tsx`, `x.test-util.mjs` (any js/ts flavour). */
export function isTestSourceName(name) {
  return /\.(test|spec)(-util)?\.[cm]?[jt]sx?$/.test(name);
}

/** sha256 hex of a file's bytes. Throws when it cannot be read. */
export function sha256File(file) {
  return createHash('sha256').update(readFileSync(file)).digest('hex');
}

/**
 * The files under `dir`, depth first, entries of each directory in name order: `collectSourceFiles` with the options
 * a digest needs (sorted, a missing `dir` yields nothing, any other read error throws).
 *
 * @param {string} dir
 * @param {{ skipDirs?: Iterable<string>, skip?: (dirName: string, parentPath: string) => boolean, accept?: (name: string) => boolean, includeSymlinks?: boolean }} [options]
 *   `skipDirs`: directory names never entered. `accept`: filters FILES by name (directories are always
 *   walked). `includeSymlinks`: yield symlinks as files (default: only real files).
 * @returns {string[]}
 */
export function walkFiles(dir, { skipDirs = [], skip, accept = () => true, includeSymlinks = false } = {}) {
  return collectSourceFiles(dir, {
    match: accept,
    skipDirs,
    skip,
    sorted: true,
    symlinks: includeSymlinks ? 'include' : 'skip',
    tolerateVanished: true,
  });
}
