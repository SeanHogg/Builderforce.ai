/**
 * The ONE reader of the root pnpm workspace: which directories are its projects, what each is called, and what the
 * workspace config (`pnpm-workspace.yaml`) declares.
 *
 * The repo is one pnpm workspace rooted at the repo root. A project names another with `workspace:*`, which carries no
 * path, so every script that follows a local dependency to its directory (`linkedPackages.mjs`, the affected-builds plan,
 * the pre-push area graph, the single-workspace guard) resolves the NAME through this module instead of keeping its own
 * glob walk. Plain Node, no dependencies: the guards that use it run before any install.
 *
 * Only the YAML this repo writes is parsed: top-level keys holding a block list (`  - item`), a block map
 * (`  key: value`) or a scalar, with `#` comments and single/double-quoted strings. Anything else is a parse error,
 * never a silent guess.
 */
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join, relative, resolve, sep } from 'node:path';
// Plain source, no install needed: Node 24 strips its types (as check-duplicate-implementations loads packages/*/src).
import { globToRegExp } from '../../packages/code/src/walk/glob.ts';

export const WORKSPACE_FILE = 'pnpm-workspace.yaml';

/**
 * Directories a workspace glob never descends into: dependency trees and VCS state, the same as pnpm's own matching.
 * NOT the repo's shared SKIP_DIRS: this answers "which projects does pnpm see", and pnpm sees a project under `out/`,
 * `build/` or `dist/` when the workspace globs name it, so skipping those here would hide a member pnpm installs.
 */
const NEVER_WALK = new Set(['node_modules', '.git']);

const toPosix = (path) => path.split(sep).join('/');

/** Strip a trailing `# comment` that is not inside quotes. */
function stripComment(line) {
  let quote = null;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (quote) {
      if (c === quote) quote = null;
    } else if (c === "'" || c === '"') {
      quote = c;
    } else if (c === '#' && (i === 0 || /\s/.test(line[i - 1]))) {
      return line.slice(0, i);
    }
  }
  return line;
}

/** A YAML scalar as written here: quoted ('' escapes ') or plain. */
function scalar(text) {
  const value = text.trim();
  if (value.length >= 2 && value.startsWith("'") && value.endsWith("'")) return value.slice(1, -1).replace(/''/g, "'");
  if (value.length >= 2 && value.startsWith('"') && value.endsWith('"')) return JSON.parse(value);
  return value;
}

/** Split `key: value` at the first `:` outside quotes that is followed by a space or the end. */
function splitPair(text, lineNo) {
  let quote = null;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quote) {
      if (c === quote) quote = null;
    } else if (c === "'" || c === '"') {
      quote = c;
    } else if (c === ':' && (i === text.length - 1 || text[i + 1] === ' ')) {
      return [scalar(text.slice(0, i)), text.slice(i + 1).trim()];
    }
  }
  throw new Error(`${WORKSPACE_FILE}:${lineNo}: expected "key: value", got "${text.trim()}"`);
}

/**
 * Parse the subset of YAML `pnpm-workspace.yaml` uses.
 *
 * @param {string} text
 * @returns {Record<string, string | string[] | Record<string, string>>}
 */
export function parseWorkspaceYaml(text) {
  const config = {};
  let key = null;
  text.split(/\r?\n/).forEach((raw, index) => {
    const lineNo = index + 1;
    const line = stripComment(raw).replace(/\s+$/, '');
    if (!line.trim()) return;
    const indent = line.length - line.trimStart().length;
    if (indent === 0) {
      const [name, value] = splitPair(line, lineNo);
      key = name;
      if (value) config[key] = scalar(value);
      return;
    }
    if (key === null) throw new Error(`${WORKSPACE_FILE}:${lineNo}: indented line before any key`);
    const body = line.trim();
    if (body.startsWith('- ')) {
      if (config[key] !== undefined && !Array.isArray(config[key])) throw new Error(`${WORKSPACE_FILE}:${lineNo}: "${key}" mixes a list and a map`);
      (config[key] ??= []).push(scalar(body.slice(2)));
      return;
    }
    if (Array.isArray(config[key])) throw new Error(`${WORKSPACE_FILE}:${lineNo}: "${key}" mixes a list and a map`);
    const [name, value] = splitPair(body, lineNo);
    (config[key] ??= {})[name] = scalar(value);
  });
  return config;
}

/** The directory holding `pnpm-workspace.yaml` at or above `fromDir`, or null when there is none. */
export function findWorkspaceRoot(fromDir) {
  let current = resolve(fromDir);
  for (;;) {
    if (existsSync(join(current, WORKSPACE_FILE))) return current;
    const parent = dirname(current);
    if (parent === current) return null;
    current = parent;
  }
}

/** The parsed workspace config at `root` (`{}` when the file is absent). */
export function readWorkspaceConfig(root) {
  const file = join(root, WORKSPACE_FILE);
  return existsSync(file) ? parseWorkspaceYaml(readFileSync(file, 'utf8')) : {};
}

/**
 * A workspace glob as a RegExp over repo-relative POSIX directory paths: `*` is one path segment's worth, `**` any
 * number of segments (zero included; `x/**` matches `x` itself), `?` one character, case-sensitive. The ONE glob
 * compiler (`packages/code/src/walk/glob.ts`), read as pnpm reads `packages:`; a leading `./` and trailing `/` are
 * dropped first.
 */
export function workspaceGlobRegExp(glob) {
  return globToRegExp(glob.replace(/^\.\//, '').replace(/\/+$/, ''), { caseSensitive: true, trailingGlobstarMatchesDir: true });
}

/** Split `packages:` into compiled positive and negative (`!`-prefixed) globs. */
function compile(patterns) {
  const positive = [];
  const negative = [];
  for (const pattern of patterns ?? []) {
    if (pattern.startsWith('!')) negative.push(workspaceGlobRegExp(pattern.slice(1)));
    else positive.push({ glob: pattern.replace(/^\.\//, ''), re: workspaceGlobRegExp(pattern) });
  }
  return { positive, negative };
}

/** Whether the repo-relative POSIX directory `relDir` is a workspace project under `patterns`. */
export function matchesWorkspace(relDir, patterns) {
  const { positive, negative } = compile(patterns);
  const dir = relDir.replace(/^\.\//, '').replace(/\/+$/, '');
  return positive.some(({ re }) => re.test(dir)) && !negative.some((re) => re.test(dir));
}

/** The literal directory prefix of a glob (`packages/*` → `packages`), and how deep below it a match can sit. */
function walkPlan(glob) {
  const segments = glob.split('/');
  const firstWild = segments.findIndex((segment) => /[*?]/.test(segment));
  if (firstWild === -1) return { base: glob, depth: 0 };
  const rest = segments.slice(firstWild);
  return { base: segments.slice(0, firstWild).join('/'), depth: rest.includes('**') ? Infinity : rest.length };
}

function* walkDirs(root, base, depth) {
  const start = join(root, base);
  if (!existsSync(start)) return;
  yield base;
  if (depth === 0) return;
  const stack = [{ rel: base, left: depth }];
  while (stack.length) {
    const { rel, left } = stack.pop();
    let entries;
    try {
      entries = readdirSync(join(root, rel), { withFileTypes: true });
    } catch (error) {
      // An unreadable directory inside a `packages:` glob could hold a project: listing the workspace without it would
      // be a wrong answer, so say which directory and why instead of skipping it.
      throw new Error(`workspace glob directory ${rel || '.'} cannot be read: ${error.message}`, { cause: error });
    }
    for (const entry of entries) {
      if (!entry.isDirectory() || NEVER_WALK.has(entry.name)) continue;
      const child = rel ? `${rel}/${entry.name}` : entry.name;
      yield child;
      if (left > 1) stack.push({ rel: child, left: left - 1 });
    }
  }
}

/**
 * Every workspace project: a directory the `packages:` globs select (and no `!` glob excludes) that holds a
 * `package.json`. Sorted by directory.
 *
 * @param {string} root Workspace root.
 * @param {string[]} [patterns] The `packages:` globs; defaults to the root's `pnpm-workspace.yaml`.
 * @returns {{ dir: string, name: string | undefined, manifest: Record<string, unknown> }[]}
 */
export function listWorkspacePackages(root, patterns = readWorkspaceConfig(root).packages ?? []) {
  const { positive, negative } = compile(patterns);
  const found = new Map();
  for (const { glob, re } of positive) {
    const { base, depth } = walkPlan(glob);
    for (const dir of walkDirs(root, base, depth)) {
      if (found.has(dir) || !re.test(dir) || negative.some((neg) => neg.test(dir))) continue;
      const file = join(root, dir, 'package.json');
      if (!existsSync(file)) continue;
      let manifest;
      try {
        manifest = JSON.parse(readFileSync(file, 'utf8'));
      } catch (error) {
        throw new Error(`workspace project ${dir}/package.json is not valid JSON: ${error.message}`);
      }
      found.set(dir, { dir, name: manifest.name, manifest });
    }
  }
  return [...found.values()].sort((a, b) => a.dir.localeCompare(b.dir));
}

const byRoot = new Map();

/**
 * Package name → absolute directory for every workspace project under `root` (cached per root: the tree does not move
 * while a script runs).
 *
 * @returns {Map<string, string>}
 */
export function workspacePackageDirs(root) {
  const key = resolve(root);
  if (!byRoot.has(key)) {
    const map = new Map();
    for (const { dir, name } of listWorkspacePackages(key)) if (name && !map.has(name)) map.set(name, join(key, dir));
    byRoot.set(key, map);
  }
  return byRoot.get(key);
}

/**
 * The directory a `workspace:` specifier points at, or null. `workspace:*` / `workspace:^` / `workspace:1.2.3` name the
 * dependency itself; `workspace:<alias>@<range>` names `<alias>`; `workspace:./path` (pnpm's path form) is relative to
 * `dir`.
 *
 * @param {string} dir     The declaring project's directory.
 * @param {string} name    The dependency's key in the manifest.
 * @param {string} spec    The specifier, starting with `workspace:`.
 * @param {string | null} [root] Workspace root; found from `dir` when omitted.
 */
export function resolveWorkspaceSpec(dir, name, spec, root = findWorkspaceRoot(dir)) {
  const body = spec.slice('workspace:'.length);
  if (body.startsWith('.') || body.startsWith('/')) return resolve(dir, body);
  if (!root) return null;
  const alias = /^((?:@[^/@]+\/)?[^@]+)@/.exec(body)?.[1];
  return workspacePackageDirs(root).get(alias ?? name) ?? null;
}

/** Repo-relative POSIX path of an absolute directory under `root`. */
export function workspaceRelative(root, absDir) {
  return toPosix(relative(root, absDir));
}
