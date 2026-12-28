/**
 * scan-codebase's file selection: which files under --root are scanned. Code extensions come from the ONE grammar registry
 * (`packages/code/src/parse/grammars.ts` `GRAMMAR_BY_EXT`, keyed without the dot), plus the non-code text formats the
 * rules read; the walk itself is the shared `collectSourceFiles` with the shared SKIP_DIRS.
 */
import { supportingFile, supportLimit } from '../projectRules.mjs';
import { statSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { collectSourceFiles } from './collectSourceFiles.mjs';
import { SKIP_DIRS } from './skipDirs.mjs';

/** Text formats that are not code (no grammar) but that the rules read: config, SQL, shell, markup, env files. */
export const NON_CODE_TEXT_EXTENSIONS = ['.json', '.yaml', '.yml', '.toml', '.sql', '.sh', '.html', '.css', '.env'];

/** Every scanned extension (with the dot): each grammar's extension, plus {@link NON_CODE_TEXT_EXTENSIONS}. */
export const textExtensions = (grammarByExt) => new Set([...Object.keys(grammarByExt).map((ext) => `.${ext}`), ...NON_CODE_TEXT_EXTENSIONS]);

export const TEXT_NAMES = new Set(['Dockerfile', '.env', '.npmrc']);
import { SKIP_FILES, SKIP_PATH_PREFIXES } from '../paths.mjs';
/**
 * Minified bundle directories, skipped by PATH (relative to --root) because their names ('webview', 'runtime-assets') are
 * too generic for the shared SKIP_DIRS: a source directory elsewhere may legitimately be called 'webview'.
 */
export { SKIP_FILES, SKIP_PATH_PREFIXES };

const posix = (p) => p.split(sep).join('/');

/**
 * The files to scan under `root` (all of it, or only `top`: a top-level directory name, or '.' for the root's own files),
 * through the shared walker and the shared SKIP_DIRS. Paths are relative to `root` either way.
 * @param {string} root
 * @param {string | undefined} top
 * @param {{ maxBytes: number, textExt: Set<string>, explicitLimit?: boolean, out?: string, ignored?: (rel: string) => boolean }} options
 */
export function walk(root, top, { maxBytes, textExt, explicitLimit, out, ignored }) {
  const stats = { oversize: 0, binaryOrOther: 0, unreadable: 0, generated: 0, ignoredFiles: 0, ignoredDirs: 0 };
  const start = top && top !== '.' ? join(root, top) : root;
  const skipIgnoredDir = (path) => {
    if (!ignored?.(posix(relative(root, path)))) return false;
    stats.ignoredDirs++;
    return true;
  };
  if (start !== root && skipIgnoredDir(start)) return { files: [], stats };
  const all = collectSourceFiles(start, {
    match: () => true,
    skipDirs: SKIP_DIRS,
    skip: (name, parent) => top === '.' || skipIgnoredDir(join(parent, name)),
    symlinks: 'skip',
    sorted: true,
    tolerateVanished: true,
  });
  const files = [];
  for (const full of all) {
    const name = full.slice(full.lastIndexOf(sep) + 1);
    if (out && (name === 'coverage.json' || name === 'findings.json' || name === 'meta.json' || name === 'agent-tools.json') && full === join(out, name)) continue;
    const dot = name.lastIndexOf('.');
    const ext = dot >= 0 ? name.slice(dot) : '';
    const rel = posix(relative(root, full));
    if (ignored?.(rel)) { stats.ignoredFiles++; continue; }
    if (SKIP_PATH_PREFIXES.some((prefix) => rel.startsWith(prefix))) { stats.generated += 1; continue; }
    const support = supportingFile(rel);
    if (!support && !(textExt.has(ext) || TEXT_NAMES.has(name)) || SKIP_FILES.test(rel)) { stats.binaryOrOther += 1; continue; }
    let size;
    try { size = statSync(full).size; } catch { stats.unreadable += 1; continue; }
    if (size > (support && !explicitLimit ? Math.max(maxBytes, supportLimit) : maxBytes)) { stats.oversize += 1; continue; }
    files.push({ rel, full, support });
  }
  files.sort((a, b) => (a.rel < b.rel ? -1 : 1));
  return { files, stats };
}
