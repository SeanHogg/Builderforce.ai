/**
 * What the files of an unpacked package import: its launcher `builderforce.mjs`, its bundle in `dist/`, and the TypeScript
 * sources in `extensions/`, which the CLI loads as they are. Read by the parser, because a bundled library may quote an
 * import in one of its messages.
 *
 * Not seen: `import(variable)` and `require(variable)`, whose package only exists while the program runs.
 */
import { existsSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { collectSourceFiles } from './collectSourceFiles.mjs';
import { isTestFile, toPosix } from './moduleImports.mjs';
import { moduleReaches, nameOf, stringValue, walk } from './oxcParse.mjs';

/** The launcher at the package root, which `bin` runs. */
const LAUNCHER = 'builderforce.mjs';

/** Node's own module that has `createRequire`. */
const NODE_MODULE = /^(node:)?module$/;

/** What a bundler calls the `require` it makes; a second one in the same chunk is `__require$1`. */
const BUNDLED_REQUIRE = /^__require(\$\d+)?$/;

/** `test-harness.ts`, `reactions.test-helpers.ts`, `resolve-target-test-helpers.ts`. */
const TEST_HELPER = /(^|[.-])test-/;

/** `import { type A, type B } from 'x'`: every name is a type. Not `import 'x'`, `import {} from 'x'` or a mixed one. */
const importsOnlyTypes = (node) => node.specifiers.length > 0
  && node.specifiers.every((specifier) => specifier.type === 'ImportSpecifier' && specifier.importKind === 'type');

/** The name a member or destructured property spells: `.a`, `['a']`, `{ a: b }`. Null when only the running program knows it. */
const keyName = (key, computed) => (computed ? stringValue(key) : nameOf(key));

/**
 * Follows the names one file gives Node's `module` and its `createRequire`, by import, assignment or destructuring.
 * Names are matched across the whole file, without scopes.
 */
function createRequireNames() {
  const modules = new Set();
  const factories = new Set();

  const isModule = (node) => {
    if (node?.type === 'AwaitExpression') return isModule(node.argument);
    if (node?.type === 'ImportExpression') return NODE_MODULE.test(stringValue(node.source) ?? '');
    if (node?.type === 'CallExpression') {
      const { callee } = node;
      const requires = callee.type === 'Identifier' && (callee.name === 'require' || BUNDLED_REQUIRE.test(callee.name));
      return requires && NODE_MODULE.test(stringValue(node.arguments[0]) ?? '');
    }
    return node?.type === 'Identifier' && modules.has(node.name);
  };
  const isFactory = (node) => {
    if (node?.type === 'Identifier') return /^createRequire(\$\d+)?$/.test(node.name) || factories.has(node.name);
    return node?.type === 'MemberExpression' && keyName(node.property, node.computed) === 'createRequire' && isModule(node.object);
  };

  return {
    /** Whether `node` is a call of `createRequire(…)`, whose result is a `require`. */
    makesRequire: (node) => node?.type === 'CallExpression' && isFactory(node.callee),
    imported(node) {
      if (!NODE_MODULE.test(node.source.value)) return;
      for (const specifier of node.specifiers) {
        const name = specifier.type === 'ImportSpecifier' ? nameOf(specifier.imported) : 'default';
        if (name === 'createRequire') factories.add(specifier.local.name);
        else if (name === 'default') modules.add(specifier.local.name);
      }
    },
    bound(target, value) {
      if (target.type === 'Identifier') {
        if (isModule(value)) modules.add(target.name);
        else if (isFactory(value)) factories.add(target.name);
      } else if (target.type === 'ObjectPattern' && isModule(value)) {
        for (const property of target.properties) {
          if (property.type === 'Property' && keyName(property.key, property.computed) === 'createRequire' && property.value.type === 'Identifier') {
            factories.add(property.value.name);
          }
        }
      }
    },
  };
}

/**
 * Every import one file runs: static ones, `import('x')`, `require('x')`, and calls of a `require` under another name.
 * An import whose names are all types is not one.
 *
 * @param {import('./oxcParse.mjs').ParsedModule} parsed
 * @returns {Array<{ specifier: string, dynamic: boolean }>}
 */
export function runtimeImports(parsed) {
  const names = createRequireNames();
  const bindings = [];
  const calls = [];
  /** Where moduleReaches places the imports that only name types: at their specifier string. */
  const typeImports = new Set();
  walk(parsed.program, (node) => {
    if (node.type === 'ImportDeclaration') {
      // Imports are hoisted, so they are known before anything that uses their names.
      names.imported(node);
      if (importsOnlyTypes(node)) typeImports.add(node.source.start);
    } else if (node.type === 'VariableDeclarator') bindings.push([node.id, node.init]);
    else if (node.type === 'AssignmentExpression') bindings.push([node.left, node.right]);
    else if (node.type === 'CallExpression') calls.push(node);
  });
  const requires = new Set();
  for (const [target, value] of bindings) {
    names.bound(target, value);
    if (target.type === 'Identifier' && names.makesRequire(value)) requires.add(target.name);
  }

  const found = moduleReaches(parsed)
    .filter(({ typeOnly, offset }) => !typeOnly && !typeImports.has(offset))
    .map(({ specifier, dynamic }) => ({ specifier, dynamic }));
  for (const { callee, arguments: [argument] } of calls) {
    // Plain `require` is among moduleReaches already.
    const renamed = callee.type === 'Identifier' && callee.name !== 'require' && (requires.has(callee.name) || BUNDLED_REQUIRE.test(callee.name));
    const specifier = renamed || names.makesRequire(callee) ? stringValue(argument) : null;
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
  const scan = (path) => ({ file: toPosix(relative(root, path)), imports: runtimeImports(parser(path, readFileSync(path, 'utf8'))) });
  const read = (dir, match, skipDirs = []) => collectSourceFiles(join(root, dir), { match, skipDirs, missingOk: true, sorted: true }).map(scan);
  const launcher = join(root, LAUNCHER);

  const manifests = new Map();
  const manifestOf = (folder) => {
    const path = join(root, folder, 'package.json');
    if (!manifests.has(folder)) manifests.set(folder, existsSync(path) ? JSON.parse(readFileSync(path, 'utf8')) : null);
    return manifests.get(folder);
  };
  const isSource = (name) => /\.[cm]?[jt]sx?$/.test(name) && !/\.d\.[cm]?ts$/.test(name) && !isTestFile(name) && !TEST_HELPER.test(name);
  return [
    ...[...(existsSync(launcher) ? [scan(launcher)] : []), ...read('dist', /\.[cm]?js$/)].map((entry) => ({ ...entry, extension: null })),
    // Their tests and test helpers are packed too, and nothing loads those.
    ...read('extensions', isSource, ['node_modules', 'test']).map((entry) => ({ ...entry, extension: manifestOf(entry.file.split('/').slice(0, 2).join('/')) })),
  ];
}
