/**
 * Node-style package resolution for the module server: a bare specifier, the directory of
 * the file importing it, and the places to also look -> the file URL the server serves it
 * at (`/@fs/<absolute path>`).
 *
 * `exports` handling is the subset the repo's packages use: string, subpath map, and
 * nested conditions and fallback arrays, taking the first of `import` / `browser` / `module` / `default` in
 * the order the package lists them (Node's own rule).
 */
import { existsSync, readFileSync, realpathSync, statSync } from 'node:fs';
import { dirname, join, resolve as resolvePath, sep } from 'node:path';

export const FS_PREFIX = '/@fs/';
const CONDITIONS = new Set(['import', 'browser', 'module', 'default']);

/**
 * Packages whose manifest has no ESM entry the browser can load (no `exports`/`module`; `main` and
 * `browser` are CommonJS), mapped to the ESM build a bundler would pick. Keyed by package name, for `.` only.
 */
const ESM_ENTRY_OVERRIDES: Readonly<Record<string, string>> = {
  'esbuild-wasm': 'esm/browser.js',
};

type ExportsField = string | readonly ExportsField[] | { [key: string]: ExportsField } | null | undefined;

/** Pick the file an `exports` field maps `subpath` ('.' or './x') to, or undefined. */
export function pickExport(field: ExportsField, subpath: string): string | undefined {
  if (field === undefined || field === null) return undefined;
  if (typeof field === 'string' || Array.isArray(field)) return subpath === '.' ? pickCondition(field) : undefined;
  const map = field as { [key: string]: ExportsField };
  if (Object.keys(map).some((key) => key.startsWith('.'))) return pickCondition(map[subpath]);
  return subpath === '.' ? pickCondition(field) : undefined;
}

function pickCondition(value: ExportsField): string | undefined {
  if (value === undefined || value === null) return undefined;
  if (typeof value === 'string') return value;
  // A fallback array (`[{ import: … }, './x.js']`): the first entry that resolves, as Node picks it.
  if (Array.isArray(value)) {
    for (const entry of value) {
      const picked = pickCondition(entry);
      if (picked !== undefined) return picked;
    }
    return undefined;
  }
  for (const [condition, next] of Object.entries(value as { [key: string]: ExportsField })) {
    if (!CONDITIONS.has(condition)) continue;
    const picked = pickCondition(next);
    if (picked !== undefined) return picked;
  }
  return undefined;
}

/** `@scope/name/sub/path` -> `{ name: '@scope/name', subpath: './sub/path' }`. */
export function splitSpecifier(specifier: string): { name: string; subpath: string } {
  const parts = specifier.split('/');
  const nameLength = specifier.startsWith('@') ? 2 : 1;
  const name = parts.slice(0, nameLength).join('/');
  const rest = parts.slice(nameLength).join('/');
  return { name, subpath: rest ? `./${rest}` : '.' };
}

export const toFsUrl = (absolutePath: string): string => `${FS_PREFIX}${absolutePath.replace(/\\/g, '/')}`;

/** The inverse of {@link toFsUrl}; undefined for a URL that is not one. */
export function fromFsUrl(pathname: string): string | undefined {
  if (!pathname.startsWith(FS_PREFIX)) return undefined;
  return decodeURIComponent(pathname.slice(FS_PREFIX.length));
}

interface PackageManifest {
  main?: string;
  module?: string;
  exports?: ExportsField;
}

function packageDirFor(name: string, startDirs: readonly string[]): string | undefined {
  for (const start of startDirs) {
    let dir = resolvePath(start);
    for (;;) {
      const candidate = join(dir, 'node_modules', name);
      if (existsSync(join(candidate, 'package.json'))) return realpathSync(candidate);
      const parent = dirname(dir);
      if (parent === dir) break;
      dir = parent;
    }
  }
  return undefined;
}

function entryOf(packageDir: string, subpath: string, name: string): string | undefined {
  const override = subpath === '.' ? ESM_ENTRY_OVERRIDES[name] : undefined;
  if (override !== undefined && existsSync(resolvePath(packageDir, override))) return resolvePath(packageDir, override);
  const manifest = JSON.parse(readFileSync(join(packageDir, 'package.json'), 'utf8')) as PackageManifest;
  const mapped = manifest.exports !== undefined
    ? pickExport(manifest.exports, subpath)
    : subpath === '.' ? (manifest.module ?? manifest.main ?? 'index.js') : subpath;
  if (mapped === undefined) return undefined;
  const entry = resolvePath(packageDir, mapped);
  return extensionlessTarget(entry) ?? entry;
}

/** Node's file resolution for an extensionless relative import (`./x` -> `./x.js`, `./x.mjs`, `./x/index.js`), as bundlers apply it. */
const EXTENSIONLESS_CANDIDATES = ['.js', '.mjs', `${sep}index.js`, `${sep}index.mjs`];

/** The file an extensionless module path stands for, or undefined when `file` is itself a file or nothing matches. */
export function extensionlessTarget(file: string): string | undefined {
  if (existsSync(file) && statSync(file).isFile()) return undefined;
  return EXTENSIONLESS_CANDIDATES.map((suffix) => file + suffix).find((candidate) => existsSync(candidate) && statSync(candidate).isFile());
}

export type Resolver = (specifier: string, importerDir: string) => string | undefined;

/**
 * A caching resolver: `sourceEntries` (a source-only package specifier -> the TypeScript file it is) first, then the
 * importer's own node_modules chain, then `alsoLookIn`.
 */
export function createResolver(alsoLookIn: readonly string[], sourceEntries: Readonly<Record<string, string>> = {}): Resolver {
  const cache = new Map<string, string | undefined>();
  return (specifier, importerDir) => {
    const source = sourceEntries[specifier];
    if (source !== undefined) return existsSync(source) ? toFsUrl(realpathSync(source)) : undefined;
    const key = `${importerDir}\0${specifier}`;
    if (cache.has(key)) return cache.get(key);
    const { name, subpath } = splitSpecifier(specifier);
    const packageDir = packageDirFor(name, [importerDir, ...alsoLookIn]);
    const entry = packageDir ? entryOf(packageDir, subpath, name) : undefined;
    const url = entry && existsSync(entry) ? toFsUrl(realpathSync(entry)) : undefined;
    cache.set(key, url);
    return url;
  };
}
