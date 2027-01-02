import { relativeModule } from '../../../packages/agent-tools/src/scan/relativeModule.mjs';
import { readModule } from './moduleText.mjs';
export { readModule };

/**
 * The modules the SERVER compile of the web app reaches, read from source text.
 *
 * It starts at every file Next renders on the server (`ENTRY`) and follows static imports, re-exports, `import()` and
 * `require()`: the Worker holds every chunk of the server compile, so a lazy `import()` counts as much as a static one. Two
 * things end a path:
 *   - the `import()` WRITTEN INSIDE the first argument of `dynamic(() => import('…'), { ssr: false })`, where `dynamic` is the
 *     default import of `next/dynamic`. One in its options stays, so does one that the loader only calls by name, and so does one
 *     behind a condition (`typeof window === 'undefined' ? … : import('…')`), whatever the condition says;
 *   - a type-only import.
 *
 * A package of this repository is read from its source, through its `exports`. One that declares itself free of side effects
 * (`sideEffects` absent of any script) is followed name by name through its barrels, as webpack does; any other module is
 * taken whole, and so is one whose export of a name cannot be made out. A package from `node_modules` is a leaf, kept by name.
 *
 * It reads text (`moduleText.mjs`) and not a syntax tree, because its rule also runs where no parser can be loaded: the scan of
 * agent-tools holds it, in the Worker too. `serverGraph.parity.test.mjs` holds the two to the same answer over the real source.
 */

const APP = 'frontend/src/';
export const ENTRY = /^frontend\/src\/(?:(?:middleware|instrumentation)|app\/(?:.+\/)?(?:page|layout|template|default|loading|error|global-error|not-found|route|sitemap|robots|manifest|icon|apple-icon|opengraph-image|twitter-image))\.(?:tsx?|jsx?)$/;
const EXTENSIONS = ['.ts', '.tsx', '.js', '.jsx', '.mjs'];
const SCRIPT = /\.[cm]?[jt]sx?$/;
/** A file that is no module: a style, a catalog, a picture. Any other import names a script. */
const ASSET = /\.(?:css|json|svg|png|jpe?g|webp|avif|gif|ico|woff2?|wasm|md|mdx|txt|glb|mp[34])(?:\?|$)/;
/** The repository's own guard scripts. The scan rules of agent-tools import them, and they are no source of the app. */
const GUARD_SCRIPT = /^(?:(?:frontend|api)\/)?scripts\//;
/** What `origin` answers for a name that is a type. */
const TYPE = Symbol('type');

/** Every package of this repository by name: where it is, what it exports, and whether unused modules of it are dropped. */
function packagesOf(texts) {
  const found = new Map();
  for (const [path, text] of texts) {
    const at = /^(packages\/[^/]+\/)package\.json$/.exec(path);
    if (!at) continue;
    const { name, exports: offered = {}, sideEffects } = JSON.parse(text);
    const shaken = sideEffects === false || (Array.isArray(sideEffects) && sideEffects.every((pattern) => pattern.endsWith('.css')));
    const byPath = typeof offered === 'object' && !Array.isArray(offered) && Object.keys(offered).every((key) => key.startsWith('.'));
    found.set(name, { dir: at[1], offered: byPath ? offered : { '.': offered }, shaken });
  }
  return found;
}

/** The conditions of an `exports` entry the server's compile meets. */
const CONDITIONS = new Set(['import', 'module', 'edge-light', 'workerd', 'worker', 'default']);

/** The file an `exports` entry names: itself, or that of its first condition that holds, at any depth. Null: none. */
function targetOf(entry) {
  if (typeof entry === 'string') return entry;
  for (const [condition, value] of Object.entries(entry ?? {})) {
    const target = Array.isArray(entry) || CONDITIONS.has(condition) ? targetOf(value) : null;
    if (target) return target;
  }
  return null;
}

/** The file a package offers at `path`, as written out or by the longest pattern (`"./*"`) that fits. Null: none. */
function offeredAt(offered, path) {
  if (Object.hasOwn(offered, path)) return targetOf(offered[path]);
  const fits = Object.keys(offered).filter((key) => {
    const [before, after] = key.split('*');
    return after !== undefined && path.length >= before.length + after.length && path.startsWith(before) && path.endsWith(after);
  }).sort((a, b) => b.indexOf('*') - a.indexOf('*') || b.length - a.length);
  if (fits.length === 0) return null;
  const [before, after] = fits[0].split('*');
  return targetOf(offered[fits[0]])?.replaceAll('*', () => path.slice(before.length, path.length - after.length)) ?? null;
}

const packageName = (specifier) => /^(?:@[^/]+\/)?[^/]+/.exec(specifier)?.[0] ?? specifier;
/** The repository path `specifier` is written for, without its extension made out. Undefined: it names a package. */
function ownPath(file, specifier) {
  if (specifier.startsWith('.')) return relativeModule(file, specifier);
  return specifier.startsWith('@/') ? APP + specifier.slice(2) : undefined;
}

/**
 * @param {Map<string, string>} texts Source by repository path: `frontend/src` and the packages with their `package.json`.
 * @returns {{ from: Map<string, string | null>, external: Map<string, Set<string>>, missing: { file: string, specifier: string }[] }}
 *   Each module reached with the one that reached it first (null for an entry), each `node_modules` specifier with every module
 *   that names it, and each import of a script of this repository that is not there.
 */
export function serverGraph(texts) {
  const packages = packagesOf(texts);
  const read = new Map();
  const moduleAt = (file) => {
    if (!read.has(file)) read.set(file, SCRIPT.test(file) ? readModule(texts.get(file)) : { reaches: [], own: new Map(), typeStars: [] });
    return read.get(file);
  };
  const existing = (base) => {
    if (base === null) return null;
    const plain = base.replace(/\.[cm]?js$/, '');
    return [base, ...EXTENSIONS.map((e) => plain + e), ...EXTENSIONS.map((e) => `${base}/index${e}`)].find((path) => texts.has(path)) ?? null;
  };
  const resolve = (file, specifier) => {
    const own = ownPath(file, specifier);
    if (own !== undefined) return existing(own);
    const name = packageName(specifier);
    const owner = packages.get(name);
    const target = owner && offeredAt(owner.offered, '.' + specifier.slice(name.length));
    // A built entry is read from the source it is built from.
    return target ? existing(relativeModule(owner.dir + 'x', target.replace(/^\.\/dist\/(.*?)\.m?js$/, './src/$1'))) : null;
  };
  const shaken = (file) => {
    for (const { dir, shaken: drops } of packages.values()) if (file.startsWith(dir)) return drops;
    return false;
  };

  const from = new Map();
  const external = new Map();
  const missing = [];
  const asked = new Set();
  const queue = [...texts.keys()].filter((path) => ENTRY.test(path)).map((file) => ({ file, names: null, by: null }));

  /** `specifier` of `file` led to no source: a package from `node_modules`, or a module of this repository that is not there. */
  const unresolved = (file, specifier) => {
    const own = ownPath(file, specifier);
    if (own === undefined) {
      if (!external.has(specifier)) external.set(specifier, new Set());
      external.get(specifier).add(file);
    } else if (!ASSET.test(specifier) && !GUARD_SCRIPT.test(own ?? '')) missing.push({ file, specifier });
  };

  /**
   * The file where `name` of a side-effect-free module really is: itself, or the module it passes on. `TYPE`: it is a type, so
   * nothing is taken. Null: it was not found here.
   */
  const origin = (file, name, seen = new Set()) => {
    if (seen.has(file + '#' + name)) return null;
    seen.add(file + '#' + name);
    const { reaches, own, typeStars } = moduleAt(file);
    if (own.has(name)) return own.get(name) ? file : TYPE;
    for (const { specifier, names, again, space } of reaches) {
      const passed = again && names?.find(([, here]) => here === name);
      if (!passed && space !== name) continue;
      const target = resolve(file, specifier);
      if (!target) return file; // from `node_modules`: this module is the one that takes it
      return (passed && origin(target, passed[0], seen)) ?? target;
    }
    for (const { specifier, names, again, space } of reaches) {
      if (!again || names || space) continue;
      const target = resolve(file, specifier);
      const there = target && origin(target, name, seen);
      if (there) return there;
    }
    const isType = typeStars.some((specifier) => {
      const target = resolve(file, specifier);
      return target && origin(target, name, seen);
    });
    return isType ? TYPE : null;
  };

  while (queue.length) {
    const { file, names, by } = queue.pop();
    if (names && shaken(file)) {
      for (const [name] of names) {
        const key = file + '#' + name;
        if (asked.has(key)) continue;
        asked.add(key);
        // A name that cannot be found is no reason to leave its module out: then all of it is taken.
        const there = origin(file, name) ?? file;
        if (there !== TYPE && !from.has(there)) queue.push({ file: there, names: null, by });
      }
      continue;
    }
    if (from.has(file)) continue;
    from.set(file, by);
    for (const reach of moduleAt(file).reaches) {
      const target = resolve(file, reach.specifier);
      if (target) queue.push({ file: target, names: reach.names, by: file });
      else unresolved(file, reach.specifier);
    }
  }
  return { from, external, missing };
}

/** How the server gets to `file`: the entry first. */
export function wayTo(from, file) {
  const way = [];
  for (let at = file; at; at = from.get(at)) way.unshift(at);
  return way;
}
