/**
 * What the files of an unpacked package import: its bundle in `dist/`, and the TypeScript sources in `extensions/`, which
 * the CLI loads as they are. Read by the parser, because a bundled library may quote an import in one of its messages.
 *
 * Not seen: `import(variable)` and `require(variable)`, whose package only exists while the program runs.
 */
import { existsSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { collectSourceFiles } from './collectSourceFiles.mjs';
import { isTestFile, toPosix } from './moduleImports.mjs';
import { moduleReaches, stringValue, walk } from './oxcParse.mjs';

/** What a bundler calls the `require` it makes; a second one in the same chunk is `__require$1`. */
const BUNDLED_REQUIRE = /^__require(\$\d+)?$/;

/** `test-harness.ts`, `reactions.test-helpers.ts`, `resolve-target-test-helpers.ts`. */
const TEST_HELPER = /(^|[.-])test-/;

/** Whether `node` is a call of Node's `createRequire(…)`, whose result is a `require`. */
const makesRequire = (node) => node?.type === 'CallExpression' && node.callee.type === 'Identifier' && /^createRequire(\$\d+)?$/.test(node.callee.name);

/**
 * Every import one file runs: static ones, `import('x')`, `require('x')`, and calls of a `require` under another name.
 *
 * @param {import('./oxcParse.mjs').ParsedModule} parsed
 * @returns {Array<{ specifier: string, dynamic: boolean }>}
 */
export function runtimeImports(parsed) {
  const found = moduleReaches(parsed).filter(({ typeOnly }) => !typeOnly).map(({ specifier, dynamic }) => ({ specifier, dynamic }));
  const calls = [];
  const names = new Set();
  walk(parsed.program, (node) => {
    if (node.type === 'VariableDeclarator' && makesRequire(node.init)) names.add(node.id.name);
    else if (node.type === 'AssignmentExpression' && makesRequire(node.right)) names.add(node.left.name);
    else if (node.type === 'CallExpression') calls.push(node);
  });
  for (const { callee, arguments: [argument] } of calls) {
    // Plain `require` is among moduleReaches already.
    const renamed = callee.type === 'Identifier' && callee.name !== 'require' && (names.has(callee.name) || BUNDLED_REQUIRE.test(callee.name));
    const specifier = renamed || makesRequire(callee) ? stringValue(argument) : null;
    if (specifier !== null) found.push({ specifier, dynamic: true });
  }
  return found;
}

/**
 * @param {string} root  The unpacked package.
 * @param {(file: string, text: string) => import('./oxcParse.mjs').ParsedModule} parser
 * @returns {Array<{ file: string, imports: Array<{ specifier: string, dynamic: boolean }>, extension: object | null }>}
 *   `extension`: the manifest of the extension the file belongs to, if it has one.
 */
export function builtImports(root, parser) {
  const read = (dir, match, skipDirs = []) => collectSourceFiles(join(root, dir), { match, skipDirs, missingOk: true, sorted: true })
    .map((path) => ({ file: toPosix(relative(root, path)), imports: runtimeImports(parser(path, readFileSync(path, 'utf8'))) }));

  const manifests = new Map();
  const manifestOf = (folder) => {
    const path = join(root, folder, 'package.json');
    if (!manifests.has(folder)) manifests.set(folder, existsSync(path) ? JSON.parse(readFileSync(path, 'utf8')) : null);
    return manifests.get(folder);
  };
  const isSource = (name) => /\.[cm]?[jt]sx?$/.test(name) && !/\.d\.[cm]?ts$/.test(name) && !isTestFile(name) && !TEST_HELPER.test(name);
  return [
    ...read('dist', /\.[cm]?js$/).map((entry) => ({ ...entry, extension: null })),
    // Their tests and test helpers are packed too, and nothing loads those.
    ...read('extensions', isSource, ['node_modules', 'test']).map((entry) => ({ ...entry, extension: manifestOf(entry.file.split('/').slice(0, 2).join('/')) })),
  ];
}
