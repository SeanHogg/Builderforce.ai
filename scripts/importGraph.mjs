// Test support shared by the packages and the frontend: the files reachable from an entry
// by STATIC imports, read as source text. ONE implementation; each caller supplies only
// how ITS non-relative specifiers resolve (`resolve`), so the walk cannot drift per package.
import { existsSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadTypeScript, parseModuleSpecifiers } from './lib/moduleImports.mjs';

const EXTENSIONS = ['', '.ts', '.tsx', '/index.ts', '/index.tsx'];
const ASSET = /\.(css|json|svg|png|jpe?g|webp|gif)$/;
const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
/** The TypeScript compiler API, loaded on first use. */
let typescript;

/** True for a specifier naming a non-code asset (css, json, image): never followed. */
export function isAssetSpecifier(specifier) {
  return ASSET.test(specifier);
}

/**
 * Specifiers a file imports or re-exports STATICALLY, read from the TypeScript AST by the
 * repo's one import extractor (`lib/moduleImports.mjs` explains why a regex cannot be trusted here).
 * Type-only imports are erased at build time and `import()` / `require()` are not static: neither is an edge.
 * @param {string} source
 * @param {string} [file] Names the grammar (`.tsx` needs JSX); defaults to TSX, a superset for these purposes.
 * @returns {string[]}
 */
export function staticSpecifiers(source, file = 'source.tsx') {
  typescript ??= loadTypeScript(REPO_ROOT);
  return parseModuleSpecifiers(typescript, file, source)
    .filter((site) => !site.dynamic && !site.typeOnly)
    .map((site) => site.specifier);
}

/** The source file a path names (extensionless, `./x.js` for `./x.ts`, or a directory index), or null. */
export function resolveSourceFile(base) {
  const bare = base.replace(/\.m?js$/, '');
  const typed = EXTENSIONS.map((extension) => bare + extension).find((candidate) => /\.tsx?$/.test(candidate) && existsSync(candidate));
  if (typed) return typed;
  // A plain JS source named directly (`./x.mjs`); TS sources above still win.
  return /\.(mjs|cjs|js)$/.test(base) && existsSync(base) && statSync(base).isFile() ? base : null;
}

/** Throws the one error every resolver uses for an import that leads nowhere. */
export function unresolved(from, specifier) {
  return new Error(`${path.basename(from)} imports '${specifier}', which resolves to no source file`);
}

/**
 * The default resolver: RELATIVE specifiers only. An asset or a non-relative specifier is
 * not followed (null); a relative one that resolves to nothing throws.
 * @returns {string | null}
 */
export function resolveRelativeOnly(specifier, from) {
  if (!specifier.startsWith('.') || isAssetSpecifier(specifier)) return null;
  const target = resolveSourceFile(path.resolve(path.dirname(from), specifier));
  if (!target) throw unresolved(from, specifier);
  return target;
}

/**
 * Walk the static graph from `entry`. `resolve(specifier, from)` returns the file to follow,
 * null to not follow it, or throws. A specifier matching `forbidden` stops the walk and is
 * returned as the end of `chain` (the files leading to it); otherwise `chain` is null.
 * @param {string} entry
 * @param {{ resolve?: (specifier: string, from: string) => string | null, forbidden?: RegExp, label?: (file: string) => string }} [options]
 * @returns {{ chain: string[] | null, reached: Set<string> }}
 */
export function walkStaticGraph(entry, { resolve = resolveRelativeOnly, forbidden, label = (file) => file } = {}) {
  const reached = new Set();
  const visit = (file, trail) => {
    if (reached.has(file)) return null;
    reached.add(file);
    const here = [...trail, label(file)];
    for (const specifier of staticSpecifiers(readFileSync(file, 'utf8'), file)) {
      if (forbidden?.test(specifier)) return [...here, specifier];
      const next = resolve(specifier, file);
      const found = next ? visit(next, here) : null;
      if (found) return found;
    }
    return null;
  };
  return { chain: visit(entry, []), reached };
}

/** Every file reachable from `entry` (relative imports unless `resolve` says more). */
export function reachableFiles(entry, resolve = resolveRelativeOnly) {
  return [...walkStaticGraph(entry, { resolve }).reached];
}
