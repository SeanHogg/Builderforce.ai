/**
 * The `tsconfig.json` half of source-package resolution.
 *
 * Every JS toolchain in this repo derives its aliases from `sourcePackages.mjs`,
 * so a new source-only package is wired into vitest, vite and esbuild the moment
 * its manifest exists. The `tsconfig` `paths` cannot import a module and so stay
 * hand-written JSON — which makes them the one place the set can still drift, and
 * the place both build failures came from.
 *
 * This module owns reading them: JSONC (these files carry comments and the guard
 * must not care), `extends` chains, tsc's own longest-wildcard resolution order,
 * and finding every project in the repository that has such a block rather than
 * relying on a hand-kept list of three — a list that is itself the drift it was
 * written to prevent, and which had already fallen four projects behind.
 */
import { SKIP_DIRS } from './skipDirs.mjs';
import { collectSourceFiles } from './collectSourceFiles.mjs';
import { existsSync, readFileSync, realpathSync, statSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, isAbsolute, join, relative, resolve } from 'node:path';


/**
 * Strip JSONC to JSON: line and block comments outside strings, then trailing
 * commas. Written rather than pulled in because the repo root has no
 * `node_modules` to install a parser into.
 */
function stripJsonc(text) {
  let out = '';
  let inString = false;
  let inLine = false;
  let inBlock = false;
  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    const next = text[i + 1];
    if (inLine) {
      if (ch === '\n') { inLine = false; out += ch; }
      continue;
    }
    if (inBlock) {
      if (ch === '*' && next === '/') { inBlock = false; i += 1; }
      continue;
    }
    if (inString) {
      out += ch;
      if (ch === '\\') { out += next ?? ''; i += 1; continue; }
      if (ch === '"') inString = false;
      continue;
    }
    if (ch === '"') { inString = true; out += ch; continue; }
    if (ch === '/' && next === '/') { inLine = true; i += 1; continue; }
    if (ch === '/' && next === '*') { inBlock = true; i += 1; continue; }
    out += ch;
  }
  return out.replace(/,(\s*[}\]])/g, '$1');
}

/**
 * One config file's own JSON. What it throws carries `file`, the config at fault (which may be a parent of the one a
 * caller asked for), and `reason`, what is wrong with it.
 */
function parseConfigFile(file) {
  const unusable = (reason, cause) => Object.assign(new Error(`${file} ${reason}`, { cause }), { file, reason });
  let text;
  try {
    text = readFileSync(file, 'utf8');
  } catch (error) {
    throw unusable(`could not be read: ${error.message}`, error);
  }
  let parsed;
  try {
    parsed = JSON.parse(stripJsonc(text.replace(/^\uFEFF/, ''))); // tsc accepts a byte order mark; `JSON.parse` does not
  } catch (error) {
    throw unusable(`is not valid JSON: ${error.message}`, error);
  }
  if (parsed === null || typeof parsed !== 'object') throw unusable('does not hold a JSON object');
  return parsed;
}

const isFile = (path) => statSync(path, { throwIfNoEntry: false })?.isFile() ?? false;

/** The config a package path names: the `.json` file, or for a directory its manifest's `tsconfig` field, or its `tsconfig.json`. */
function configAt(path) {
  const manifest = join(path, 'package.json');
  const field = isFile(manifest) ? parseConfigFile(manifest).tsconfig : undefined;
  const named = typeof field === 'string' ? [join(path, field), `${join(path, field)}.json`, join(path, field, 'tsconfig.json')] : [];
  return [path, `${path}.json`, ...named, join(path, 'tsconfig.json')].find((file) => file.endsWith('.json') && isFile(file));
}

/**
 * The config a package specifier names, looked up from `fromDir` as tsc does: the nearest `node_modules` that has it, through
 * the package's `exports` when it declares them (Node's own resolver reads those, and like tsc adds no `.json` to an exported
 * path), else by `configAt`. Undefined: not found. Throws, with `file` and `reason`, for a manifest that cannot be read.
 */
function packageConfig(spec, fromDir) {
  const [, name, rest = ''] = /^((?:@[^/]+\/)?[^/]+)(?:\/(.*))?$/.exec(spec) ?? [];
  if (!name) return undefined;
  for (let dir = fromDir; ; dir = dirname(dir)) {
    const root = join(dir, 'node_modules', name);
    const manifest = join(root, 'package.json');
    let found;
    if (isFile(manifest) && parseConfigFile(manifest).exports) {
      try {
        found = createRequire(join(dir, 'tsconfig.json')).resolve(spec);
      } catch (error) {
        // The manifest was changed since it was parsed just above, to something Node cannot read.
        if (error.code === 'ERR_INVALID_PACKAGE_CONFIG') throw Object.assign(error, { file: manifest, reason: error.message });
        // Not exported, exported wrongly, or exported and not there: not found, which the caller is told.
        if (!['ERR_PACKAGE_PATH_NOT_EXPORTED', 'ERR_INVALID_PACKAGE_TARGET', 'MODULE_NOT_FOUND'].includes(error.code)) throw error;
      }
    } else {
      found = configAt(join(root, rest));
    }
    if (found?.endsWith('.json')) return realpathSync(found); // what IT extends is looked up from where it really is
    if (dirname(dir) === dir) return undefined;
  }
}

/** Whether an install put `file` there, rather than the repo itself, whose packages `node_modules` links to. */
const isInstalled = (file) => (existsSync(file) ? realpathSync(file) : file).split(/[\\/]/).includes('node_modules');

/**
 * The file one `extends` entry names. When there is none: the paths it could be at (`missing`), empty for a package, and
 * for a package whose manifest is unusable the `reason`: an install may be writing it, which is no fault of the repo's.
 */
function resolveExtends(spec, fromDir) {
  if (typeof spec !== 'string') return { missing: [] };
  if (!spec.startsWith('.') && !isAbsolute(spec)) {
    try {
      return { found: packageConfig(spec, fromDir), missing: [] };
    } catch (error) {
      if (!error.file || !isInstalled(error.file)) throw error;
      return { missing: [], reason: error.message };
    }
  }
  const path = resolve(fromDir, spec);
  // Without `.json` the name can be a directory's, beside the file that is meant.
  const candidates = spec.endsWith('.json') ? [path] : [path, `${path}.json`];
  const found = candidates.find((file) => (file.endsWith('.json') ? existsSync(file) : isFile(file)));
  return { found, missing: found ? [] : candidates.filter((file) => !existsSync(file)) };
}

/** One of `unresolvedExtends`, for a message. */
export function describeUnresolved({ file, spec, reason }) {
  return `${file} extends ${JSON.stringify(spec)}, which cannot be found${reason ? ` (${reason})` : ''}`;
}

/**
 * Parse a tsconfig, following `extends` (a path, a package, or an array of them) so an inherited `paths` block counts.
 *
 * @param {string} file Absolute path to a tsconfig.
 * @returns {{ compilerOptions: Record<string, any>, include: string[], exclude: string[], configFiles: string[],
 *   missingConfigs: string[], unresolvedExtends: { file: string, spec: unknown, reason?: string }[] }}
 *   `configFiles`: every config read, `file` first. `missingConfigs`: where an extended path would be, were it there.
 *   `unresolvedExtends`: each package that was not found, with the config that extends it; `reason`: what is wrong with
 *   the installed package, when it is there. All absolute.
 *   Throws what `parseConfigFile` throws, for this file or a parent.
 */
export function readTsconfig(file) {
  const config = readChain(file, []);
  return { ...config, configFiles: [...new Set(config.configFiles)], missingConfigs: [...new Set(config.missingConfigs)] };
}

/** `children`: the configs on the way here, each extending the next. Only they make a cycle; two parents may share a base. */
function readChain(file, children) {
  const config = { compilerOptions: {}, include: [], exclude: [], configFiles: [file], missingConfigs: [], unresolvedExtends: [] };
  if (children.includes(file)) return config;
  // Later wins: each entry of `extends` over those before it, the config itself over all. `paths` in a child REPLACES the
  // parent's — tsc merges compilerOptions key by key, not deeply.
  const apply = ({ compilerOptions, include, exclude }) => {
    Object.assign(config.compilerOptions, compilerOptions);
    if (include.length) config.include = include;
    if (exclude.length) config.exclude = exclude;
  };

  const parsed = parseConfigFile(file);
  for (const spec of [parsed.extends || []].flat()) {
    const { found, missing, reason } = resolveExtends(spec, dirname(file));
    if (!found) {
      if (missing.length) {
        config.missingConfigs.push(...missing);
        console.error(`[tsconfig] ${describeUnresolved({ file, spec })}`);
      } else config.unresolvedExtends.push({ file, spec, reason });
      continue;
    }
    const parent = readChain(found, [...children, file]);
    for (const list of ['configFiles', 'missingConfigs', 'unresolvedExtends']) config[list].push(...parent[list]);
    // The parent is fully resolved (its own chain already rebased onto ITS dir), so
    // everything it carries is relative to `dirname(found)`. Rebase it onto the
    // child's dir before merging: callers resolve against the child's dir only.
    apply(rebaseConfig(parent, dirname(found), dirname(file)));
  }
  apply({ compilerOptions: parsed.compilerOptions ?? {}, include: parsed.include ?? [], exclude: parsed.exclude ?? [] });
  return config;
}

/** `target` (relative to `fromDir`) re-expressed relative to `toDir`, POSIX-separated, `./`-led when local. */
function rebasePath(target, fromDir, toDir) {
  const rel = relative(toDir, resolve(fromDir, target)).split('\\').join('/');
  return rel.startsWith('.') ? rel : `./${rel}`;
}

/**
 * Re-express an inherited config's path-like values (`paths` targets, `baseUrl`,
 * `rootDir`, `outDir`, `include`, `exclude`) relative to the extending config's dir.
 * tsc resolves each against the config that DECLARED it; the guard resolves against
 * the project's own dir, so inherited values must be moved to match.
 */
function rebaseConfig(config, fromDir, toDir) {
  if (fromDir === toDir) return config;
  const options = { ...config.compilerOptions };
  if (options.paths) {
    options.paths = Object.fromEntries(
      Object.entries(options.paths).map(([key, targets]) => [key, (targets ?? []).map((t) => rebasePath(t, fromDir, toDir))]),
    );
  }
  for (const key of ['baseUrl', 'rootDir', 'outDir']) {
    if (typeof options[key] === 'string') options[key] = rebasePath(options[key], fromDir, toDir);
  }
  const rebaseGlobs = (globs) => globs.map((g) => {
    const rel = relative(toDir, resolve(fromDir, g)).split('\\').join('/');
    return rel || '.';
  });
  return { compilerOptions: options, include: rebaseGlobs(config.include), exclude: rebaseGlobs(config.exclude) };
}

/**
 * Resolve a bare specifier the way tsc does: exact key first, then the longest
 * matching `prefix/*` key with its capture substituted into the target.
 *
 * @param {Record<string, string[]>} paths
 * @param {string} fromDir Directory the `paths` are relative to.
 * @param {string} specifier
 * @returns {string | null} Absolute, extensionless for a wildcard target.
 */
export function resolveThroughPaths(paths, fromDir, specifier) {
  return pathsCandidates(paths, fromDir, specifier)[0] ?? null;
}

/**
 * Every target the matching `paths` key lists, in order — tsc stops at the first that
 * exists, esbuild skips a `.d.ts` and tries the next (rule 10, `wranglerBundles.mjs`).
 *
 * @param {Record<string, string[]>} paths
 * @param {string} fromDir Directory the `paths` are relative to.
 * @param {string} specifier
 * @returns {string[]} Absolute; empty when no key matches.
 */
export function pathsCandidates(paths, fromDir, specifier) {
  const exact = paths[specifier];
  if (exact?.length) return exact.map((target) => resolve(fromDir, target));

  const wildcards = Object.keys(paths)
    .filter((key) => key.endsWith('/*') && specifier.startsWith(key.slice(0, -1)))
    .sort((a, b) => b.length - a.length);
  for (const key of wildcards) {
    const targets = paths[key];
    if (!targets?.length) continue;
    return targets.map((target) => resolve(fromDir, target.replace('*', specifier.slice(key.length - 1))));
  }
  return [];
}

/**
 * A `paths` target is written the way tsc reads it, which is not always the file
 * name: a wildcard target (`…/src/*`) stops at the extensionless path and tsc
 * appends the extension itself. Both spellings point at the same source.
 *
 * @param {string | null} candidate
 * @param {string | undefined} entry Absolute path of the file the specifier must reach.
 */
export function resolvesTo(candidate, entry) {
  if (!candidate || !entry) return false;
  return [candidate, `${candidate}.ts`, `${candidate}.tsx`, join(candidate, 'index.ts')].includes(entry);
}

/**
 * The directories a project's `include` globs actually compile.
 *
 * Only the literal prefix of each glob is used — the guard scans directories, so
 * `src/**\/*.ts` and `**\/*.tsx` become `src` and the project root. That is
 * broader than tsc's own file set and deliberately so: a project that compiles a
 * file must resolve what that file imports, and over-scanning can only make the
 * guard notice more.
 *
 * @param {string} tsconfigFile Absolute.
 * @param {{ include: string[] }} config
 * @returns {string[]} Absolute directories that exist.
 */
export function includedDirs(tsconfigFile, config) {
  const base = dirname(tsconfigFile);
  const globs = config.include.length ? config.include : ['.'];
  const dirs = globs.map((glob) => {
    const literal = glob.split('/').reduce((acc, part) => {
      if (acc.stopped || part.includes('*') || part.includes('?')) return { parts: acc.parts, stopped: true };
      return { parts: [...acc.parts, part], stopped: false };
    }, { parts: [], stopped: false }).parts;
    return resolve(base, ...(literal.length ? literal : ['.']));
  });
  return [...new Set(dirs)].filter((dir) => existsSync(dir) && statSync(dir).isDirectory());
}

/**
 * Directories a project reaches through its OWN non-package aliases.
 *
 * `clients/vscode/webview/tsconfig.canvas.json` maps `@/*` at `frontend/src` and
 * compiles those files — which is exactly how the canvas bundle came to compile
 * frontend source that imported a package the canvas project had never heard of.
 * A project that aliases another app's source owns that source's imports too.
 *
 * @param {string} tsconfigFile Absolute.
 * @param {{ compilerOptions: Record<string, any> }} config
 * @param {string} repoRoot
 * @returns {string[]} Absolute directories inside the repo, excluding the project's own tree.
 */
export function aliasedSourceDirs(tsconfigFile, config, repoRoot) {
  const base = dirname(tsconfigFile);
  const paths = config.compilerOptions?.paths ?? {};
  const dirs = new Set();
  for (const [key, targets] of Object.entries(paths)) {
    if (key.startsWith('@builderforce/')) continue;
    for (const target of targets ?? []) {
      const literal = String(target).split('/').filter((part) => !part.includes('*'));
      const dir = resolve(base, ...literal);
      if (!existsSync(dir) || !statSync(dir).isDirectory()) continue;
      if (relative(repoRoot, dir).startsWith('..')) continue;
      if (!relative(base, dir).startsWith('..')) continue; // inside the project — already included
      dirs.add(dir);
    }
  }
  return [...dirs];
}

/**
 * @typedef {object} TsconfigProject
 * @property {string} file      Absolute path to the tsconfig.
 * @property {string} relative  Repo-relative, POSIX-separated — the name in guard output.
 * @property {string} dir       Directory the `paths` resolve against.
 * @property {Record<string, string[]>} paths
 * @property {string[]} sources Absolute directories whose imports this project must resolve.
 */

/**
 * Every tsconfig in the repository, with its effective `paths` and source dirs.
 *
 * @param {string} repoRoot
 * @param {{
 *   listDir?: (dir: string) => import('node:fs').Dirent[],
 *   onUnreadable?: (file: string, error: Error & { file?: string, reason?: string }) => void,
 * }} [options] `listDir`: see `collectSourceFiles`. `onUnreadable`: told of each config that cannot be used, which is
 *   then left out of the result; `error.file` is the one at fault, the config itself or one it extends. Without it the
 *   first one throws: a project is never dropped in silence.
 * @returns {TsconfigProject[]} Sorted by path, so guard output is stable.
 */
export function findTsconfigProjects(repoRoot, { listDir, onUnreadable } = {}) {
  /** @type {TsconfigProject[]} */
  const projects = [];
  for (const full of collectSourceFiles(repoRoot, { match: /^tsconfig(\..+)?\.json$/, skipDirs: SKIP_DIRS, listDir })) {
    let config;
    try {
      config = readTsconfig(full);
    } catch (error) {
      if (!onUnreadable) throw new Error(`could not use ${full}: ${error.message}`, { cause: error });
      onUnreadable(full, error);
      continue;
    }
    // Only a broken install is worth a word here: a project whose packages are not installed at all is usual (CI guards).
    for (const unresolved of config.unresolvedExtends) if (unresolved.reason) console.error(`[tsconfig] ${describeUnresolved(unresolved)}`);
    projects.push({
      file: full,
      relative: relative(repoRoot, full).split('\\').join('/'),
      dir: dirname(full),
      paths: config.compilerOptions?.paths ?? {},
      sources: [...includedDirs(full, config), ...aliasedSourceDirs(full, config, repoRoot)],
    });
  }
  return projects.sort((a, b) => a.relative.localeCompare(b.relative));
}
