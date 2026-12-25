/**
 * What a source tree IMPORTS — read from the oxc AST (`./oxcParse.mjs`).
 *
 * A regex cannot answer this question in this repository, which is full of source
 * code INSIDE strings: `packages/ide-templates/src/scaffolds.ts` is a map of file
 * CONTENTS, and `packages/creation-canvas-contract/src/qa.ts` emits generated
 * Playwright specs line by line. A regex reports those as the package's own
 * imports, and a guard built on one either fails on packages that are not
 * dependencies or gets its pattern narrowed until it stops seeing real imports.
 *
 * Neither does `ts.preProcessFile`, which is what this module used first and what
 * `frontend/scripts/check-declared-deps.mjs` was written on. It is a LEXICAL
 * scanner, not a parser: `lines.push(\`import { test } from '@playwright/test';\`)`
 * inside a template literal is reported as an import of `@playwright/test`, and
 * the first run of the source-package guard duly demanded that the canvas
 * contract declare a dependency on Playwright it does not have. Parsing is the
 * main cost of a scan, so only files that survive the `mustContain` pre-filter are
 * parsed, once — and it is the difference between a guard people trust and one they
 * learn to add exceptions to.
 *
 * This module owns ONE thing: turning a set of directories into the list of bare
 * specifiers their source files import, with a file and line for each. What those
 * specifiers OUGHT to be is `declaredDependencies.mjs`'s question, and which
 * packages they resolve to is `../sourcePackageGraph.mjs`'s. Reading one file is
 * `sourceFacts.mjs`'s, and what survives to the next run `importFactsCache.mjs`'s.
 */
import { existsSync, statSync } from 'node:fs';
import { builtinModules } from 'node:module';
import { isAbsolute, relative, resolve, sep } from 'node:path';
import { collectSourceFiles as walkSourceFiles } from './collectSourceFiles.mjs';
import { createDirLister } from './dirLister.mjs';
import { isTestSourceName } from './hashTree.mjs';
import { loadParser, moduleReaches } from './oxcParse.mjs';
import { SKIP_DIRS } from './skipDirs.mjs';
import { createSourceFacts } from './sourceFacts.mjs';

const SOURCE_FILE = /\.[cm]?[jt]sx?$/;

const BUILTINS = new Set([...builtinModules, ...builtinModules.map((m) => `node:${m}`)]);

/** Concurrent open file handles while scanning. Enough to hide per-open latency, not enough to exhaust the table. */
const READ_CONCURRENCY = 48;

/**
 * The parser handle every function here takes (`(file, text) => ParsedModule`): oxc, loaded by `./oxcParse.mjs`.
 * `loadTypeScript` is the name callers (and `sourcePackageReach.test.ts`) used while this was the TypeScript
 * compiler API, which TypeScript 7 does not have; it is the same function as `loadParser`.
 */
export { loadParser, loadParser as loadTypeScript };

/**
 * Every source file under `dir`, recursively.
 *
 * @param {string} dir Absolute.
 * @param {(name: string) => boolean} [skip] Extra directory names to skip.
 * @param {(dir: string) => import('node:fs').Dirent[]} [listDir] See `collectSourceFiles`.
 * @returns {string[]} Absolute paths. Empty when `dir` does not exist.
 */
export function collectModuleSources(dir, skip, listDir) {
  return walkSourceFiles(dir, { match: SOURCE_FILE, skipDirs: SKIP_DIRS, skip, missingOk: true, allowFile: true, listDir });
}

/**
 * @typedef {object} ImportSite
 * @property {string} specifier Bare specifier exactly as written.
 * @property {string} file      Absolute path of the importing file.
 * @property {string} relative  The same path, repo-relative and POSIX-separated.
 * @property {number} line      1-indexed line of the import.
 * @property {boolean} isTest   True for `*.test.*` / `*.spec.*` and config files.
 */

/** `@scope/name/sub` → `@scope/name`; `pkg/sub` → `pkg`. */
export function packageRoot(specifier) {
  const parts = specifier.split('/');
  return specifier.startsWith('@') ? parts.slice(0, 2).join('/') : parts[0];
}

/** Windows separators out, so guard output reads the same on every machine. */
export function toPosix(path) {
  return path.split(sep).join('/');
}

/**
 * Every module specifier the PARSER sees — static imports and re-exports,
 * `import(...)` (expression and type position) and `require(...)`.
 *
 * A specifier inside a string or a template literal is not a node of any of these
 * kinds, which is the whole reason this walks the tree instead of scanning tokens.
 *
 * @param {(file: string, text: string) => import('./oxcParse.mjs').ParsedModule} parser From `loadParser`.
 * @param {string} file
 * @param {string} text
 * Each carries `dynamic` (an `import()` / `require()` call: not an edge of the STATIC graph)
 * and `typeOnly` (`import type`, `export type`, `import('x')` in a type: erased at build time).
 *
 * @returns {{ specifier: string, pos: number, dynamic: boolean, typeOnly: boolean }[]}
 */
export function parseModuleSpecifiers(parser, file, text) {
  const parsed = parser(file, text);
  return moduleReaches(parsed).map(({ specifier, offset, dynamic, typeOnly }) => ({ specifier, pos: offset, dynamic, typeOnly }));
}

/** A `.ts` / `.tsx` source a code guard checks: not a declaration (`.d.ts`) and not a test or spec. */
export function isCheckedTsSource(path) {
  return /\.tsx?$/.test(path) && !/\.d\.ts$/.test(path) && !/\.(test|spec)\.tsx?$/.test(path);
}

/** A file whose imports are dev-time only: tests, shared test utilities (`*.test-util.*`), and the configs that run them. */
export function isTestFile(file) {
  const name = file.split(/[\\/]/).pop() ?? '';
  return isTestSourceName(name) || /\.config\.[cm]?[jt]s$/.test(name);
}

/** `fn` over `items`, at most `READ_CONCURRENCY` at a time, results in item order. */
async function mapPooled(items, fn) {
  const results = new Array(items.length);
  let next = 0;
  async function worker() {
    while (next < items.length) {
      const index = next;
      next += 1;
      results[index] = await fn(items[index]);
    }
  }
  await Promise.all(Array.from({ length: Math.min(READ_CONCURRENCY, items.length) }, worker));
  return results;
}

/** The `mustContain` filter as a list; undefined when there is none. */
const needleList = (mustContain) => (mustContain === undefined ? undefined : [mustContain].flat());

/** The bare (non-relative, non-builtin) imports among a file's `reaches`. */
function bareSites(repoRoot, file, reaches) {
  /** @type {ImportSite[]} */
  const sites = [];
  for (const [specifier, line] of reaches) {
    if (specifier.startsWith('.') || specifier.startsWith('/')) continue;
    if (BUILTINS.has(specifier) || BUILTINS.has(packageRoot(specifier))) continue;
    sites.push({ specifier, file, relative: toPosix(relative(repoRoot, file)), line, isTest: isTestFile(file) });
  }
  return sites;
}

/**
 * The bare (non-relative, non-builtin) specifiers imported anywhere under `dirs`, each file counted once.
 *
 * @param {object} options
 * @param {(file: string, text: string) => import('./oxcParse.mjs').ParsedModule} options.ts The parser from `loadParser`.
 * @param {string} options.repoRoot
 * @param {string[]} options.dirs Absolute directories (or files) to scan.
 * @param {string | string[]} [options.mustContain] Skip any file whose text contains
 *   none of these substrings. A cheap pre-filter for the callers that only care about one
 *   family of specifiers over a very large tree.
 * @returns {Promise<ImportSite[]>}
 */
export async function scanBareImports({ ts, repoRoot, dirs, mustContain }) {
  const files = [...new Set(dirs.flatMap((dir) => collectModuleSources(dir)))];
  const factsOf = createSourceFacts({ ts });
  const needles = needleList(mustContain);
  return (await mapPooled(files, async (file) => bareSites(repoRoot, file, (await factsOf(file, needles))?.reaches ?? []))).flat();
}

/**
 * The candidate extensions a relative specifier resolves through, in tsc's bundler order.
 * NodeNext sources spell `./x.js` for a file that is `./x.ts` on disk, so a `.js`
 * specifier tries the TypeScript spellings too.
 */
const RELATIVE_SUFFIXES = ['', '.ts', '.tsx', '.mts', '.cts', '.js', '.jsx', '.mjs', '.cjs', '/index.ts', '/index.tsx', '/index.js'];

const isFileOnDisk = (path) => existsSync(path) && statSync(path).isFile();

/**
 * The source file a relative import resolves to, or null when nothing on disk matches.
 *
 * @param {string} fromFile
 * @param {string} specifier
 * @param {(path: string) => boolean} [isFile] Defaults to asking the disk; `createDirLister().isFile` asks its listings.
 */
export function resolveRelativeFile(fromFile, specifier, isFile = isFileOnDisk) {
  const base = resolve(fromFile, '..', specifier);
  const stems = /\.[cm]?jsx?$/.test(base) ? [base.replace(/\.([cm]?)js(x?)$/, '.$1ts$2'), base] : [base];
  for (const stem of stems) {
    for (const suffix of RELATIVE_SUFFIXES) {
      const candidate = stem + suffix;
      if (SOURCE_FILE.test(candidate) && isFile(candidate)) return candidate;
    }
  }
  return null;
}

/**
 * A scanner that reads each directory once, and parses each file once.
 *
 * The projects in this repo overlap heavily — `frontend/tsconfig.json` compiles
 * `frontend/`, and the VS Code canvas project compiles `frontend/src` through its
 * own `@/*` alias — so a guard that walks per project reads the same tens of
 * thousands of files several times over. What it remembers is per scanner instance,
 * and a guard process is short-lived, so it never goes stale. Give every reader in one
 * run the SAME scanner (and `lister`): two scanners read the files they share twice.
 *
 * `reachOutside` answers the second question a project's sources raise: which files
 * OUTSIDE its source dirs it compiles because something inside reaches them by
 * RELATIVE import, followed transitively. `clients/vscode/webview` includes only
 * `src`, and imports `../../src/pageEngineBridgeProtocol.ts`, which imports
 * `@seanhogg/builderforce-local-inference` — tsc compiles that file into the webview program
 * and needs the package's `paths` entry, but a guard that scanned only the included
 * dirs never saw the import, and the missing entry shipped. A project owns the
 * imports of every file it compiles, however the file got into the program.
 *
 * It rides the scan's own reads: every file read records the `../` specifiers a quick
 * read finds (a `./` one cannot leave the dir its file is in), and only a file with
 * one that lands outside the project is parsed. Bounded by `limit` reached files.
 *
 * @param {{
 *   ts: (file: string, text: string) => import('./oxcParse.mjs').ParsedModule,
 *   repoRoot: string,
 *   limit?: number,
 *   lister?: ReturnType<typeof createDirLister>,
 *   cache?: ReturnType<typeof import('./importFactsCache.mjs').openImportFactsCache>,
 * }} options
 * @returns {{
 *   scan: (dirs: string[], mustContain?: string | string[]) => Promise<ImportSite[]>,
 *   reachOutside: (dirs: string[], mustContain?: string | string[]) => Promise<string[]>,
 *   reachFrom: (entry: string, root: string) => Promise<Set<string>>,
 * }}
 */
export function createImportScanner({ ts, repoRoot, limit = 2000, lister = createDirLister(), cache }) {
  const factsOf = createSourceFacts({ ts, cache });
  /** @type {Map<string, string[]>} dir (or file) → its source files. */
  const filesByDir = new Map();
  /** @type {Map<string, { file: string, bases: string[] }[]>} dir → its files with a `../` specifier, and where each points. */
  const parentsByDir = new Map();
  /** @type {Map<string, Promise<ImportSite[]>>} dir and filter → the sites under it. */
  const sitesByDir = new Map();
  /** @type {Map<string, ImportSite[]>} file → its bare imports, whichever dirs it was found under. */
  const sitesByFile = new Map();
  /** @type {Map<string, Promise<string[]>>} file → files its relative imports resolve to (parsed). */
  const parsedTargets = new Map();

  const filesUnder = (dir) => {
    let files = filesByDir.get(dir);
    if (!files) {
      // A reached file is scanned as a "dir" of its own: the listings already know it is one.
      files = SOURCE_FILE.test(dir) && lister.isFile(dir) ? [dir] : collectModuleSources(dir, undefined, lister.list);
      filesByDir.set(dir, files);
    }
    return files;
  };

  const parentsUnder = async (dir, needles) => {
    let found = parentsByDir.get(dir);
    if (!found) {
      found = [];
      for (const file of filesUnder(dir)) {
        const parents = (await factsOf(file, needles))?.parents ?? [];
        if (parents.length > 0) found.push({ file, bases: parents.map((specifier) => resolve(file, '..', specifier)) });
      }
      parentsByDir.set(dir, found);
    }
    return found;
  };

  const sitesIn = async (file, needles) => {
    const facts = await factsOf(file, needles);
    if (!facts || (needles && !facts.contains[needles.join(',')])) return [];
    let sites = sitesByFile.get(file);
    if (!sites) {
      sites = bareSites(repoRoot, file, facts.reaches);
      sitesByFile.set(file, sites);
    }
    return sites;
  };

  const relativeTargets = (file) => {
    let targets = parsedTargets.get(file);
    if (!targets) {
      // A non-script entry (a package's exported `./tokens.css`) reaches no module, and is not JavaScript to parse.
      targets = SOURCE_FILE.test(file)
        ? factsOf(file).then((facts) =>
            (facts?.reaches ?? [])
              .filter(([specifier]) => specifier.startsWith('.'))
              .map(([specifier]) => resolveRelativeFile(file, specifier, lister.isFile))
              .filter((target) => target !== null),
          )
        : Promise.resolve([]);
      parsedTargets.set(file, targets);
    }
    return targets;
  };

  const followable = (file) => {
    const rel = relative(repoRoot, file);
    if (rel.startsWith('..') || isAbsolute(rel)) return false;
    return !rel.split(sep).some((part) => SKIP_DIRS.has(part));
  };

  const scanner = {
    async scan(dirs, mustContain) {
      const needles = needleList(mustContain);
      const pending = dirs.map((dir) => {
        const key = [dir, (needles ?? ['']).join(',')].join('|');
        let sites = sitesByDir.get(key);
        if (!sites) {
          sites = mapPooled(filesUnder(dir), (file) => sitesIn(file, needles)).then((perFile) => perFile.flat());
          sitesByDir.set(key, sites);
        }
        return sites;
      });
      return (await Promise.all(pending)).flat();
    },

    async reachFrom(entry, root) {
      // Named by a manifest, not found by a listing: one that is not there is a mistake, never a file deleted meanwhile.
      if (SOURCE_FILE.test(entry) && !lister.isFile(entry)) throw new Error(`the entry ${entry} is not a file`);
      const reached = new Set([entry]);
      const pending = [entry];
      while (pending.length) {
        const file = pending.pop();
        if (!file) break;
        for (const target of await relativeTargets(file)) {
          if (!target.startsWith(root + sep) || reached.has(target) || !followable(target)) continue;
          reached.add(target);
          pending.push(target);
        }
      }
      return reached;
    },

    async reachOutside(dirs, mustContain) {
      await scanner.scan(dirs, mustContain);
      const inside = (file) => dirs.some((dir) => file === dir || file.startsWith(dir + sep));
      const needles = needleList(mustContain);
      /** @type {string[]} */
      const pending = [];
      for (const dir of dirs) {
        for (const { file, bases } of await parentsUnder(dir, needles)) if (!bases.every(inside)) pending.push(file);
      }

      /** @type {Set<string>} */
      const reached = new Set();
      while (pending.length && reached.size < limit) {
        const file = /** @type {string} */ (pending.pop());
        for (const target of await relativeTargets(file)) {
          if (inside(target) || reached.has(target) || !followable(target)) continue;
          reached.add(target);
          pending.push(target);
        }
      }
      if (reached.size >= limit) {
        console.warn(`relative-import reach stopped at ${limit} files outside ${dirs.map((dir) => toPosix(relative(repoRoot, dir))).join(', ')}`);
      }
      return [...reached].sort();
    },
  };
  return scanner;
}
