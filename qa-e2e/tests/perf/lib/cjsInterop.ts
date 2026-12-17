/**
 * CommonJS -> ES module interop for the harness's module server.
 *
 * The server serves dist files unbundled, but some dependencies a dist file imports are
 * CommonJS only (sucrase's ESM build imports `ts-interface-checker` and `lines-and-columns`).
 * A browser cannot run those, so the server bundles such a file to ESM and re-exports its
 * named exports, as Vite's dependency pre-bundling does. The export names come from Node:
 * the file is required once in the test process (these are pure libraries).
 */
import { buildSync } from 'esbuild';
import { createRequire } from 'node:module';
import { basename, dirname } from 'node:path';

const ESM_SYNTAX = /^\s*(?:import\s*[\w{*'"]|export\s)/m;
const CJS_SYNTAX = /\bmodule\.exports\b|\bexports\.\w+\s*=|\brequire\s*\(/;
const IDENTIFIER = /^[A-Za-z_$][\w$]*$/;

/** True for a JavaScript source written as CommonJS (no import/export statement, CommonJS markers present). */
export function isCommonJs(source: string): boolean {
  return !ESM_SYNTAX.test(source) && CJS_SYNTAX.test(source);
}

/** The names a CommonJS module exports that an ES module can import by name. */
export function namedExportsOf(file: string): string[] {
  let loaded: unknown;
  try {
    loaded = createRequire(file)(file);
  } catch {
    // error-logging: a module that cannot load in Node still gets its default export; named imports then fail loudly in the page.
    return [];
  }
  if (loaded === null || (typeof loaded !== 'object' && typeof loaded !== 'function')) return [];
  return Object.keys(loaded).filter((name) => name !== 'default' && name !== '__esModule' && IDENTIFIER.test(name));
}

/** `file` (CommonJS) bundled to one ES module: its default export (as bundlers pick it) plus each named export. */
export function commonJsAsEsm(file: string): string {
  const names = namedExportsOf(file);
  const entry = [
    `const m = require(${JSON.stringify(`./${basename(file)}`)});`,
    // Bundler semantics: a transpiled ES module (`__esModule`) exports its `default`; plain CommonJS is its `module.exports`.
    'export default m && m.__esModule ? m.default : m;',
    ...(names.length ? [`export const { ${names.join(', ')} } = m;`] : []),
  ].join('\n');
  const result = buildSync({
    stdin: { contents: entry, resolveDir: dirname(file), loader: 'js' },
    bundle: true, format: 'esm', platform: 'browser', write: false,
    define: { 'process.env.NODE_ENV': '"production"' },
  });
  return result.outputFiles[0]!.text;
}
