/** The text reader of the server graph finds in the real source what the repository's parser (oxc) finds there. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, relative, resolve } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { moduleReaches, stringValue } from '../../../packages/agent-tools/src/scan/estree.mjs';
import { collectSourceFiles } from '../../../scripts/lib/collectSourceFiles.mjs';
import { loadParser, walk } from '../../../scripts/lib/oxcParse.mjs';
import { SKIP_DIRS } from '../../../scripts/lib/skipDirs.mjs';
import { readModule } from './serverGraph.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../../..');
const isOff = (property) => property.key?.name === 'ssr' && property.value?.value === false;
const lazyOnly = (node, child) => node.type === 'CallExpression' && node.callee.name === 'dynamic' && node.arguments[0] === child
  && node.arguments[1]?.properties?.some(isOff);

/** The modules the server's compile takes, from the syntax tree. */
function taken(program) {
  const found = new Set();
  walk(program, (node, ancestors) => {
    const isType = node.importKind === 'type' || node.exportKind === 'type';
    if (isType || (node.specifiers?.length === 0 && node.type === 'ExportNamedDeclaration')) return;
    if (node.type === 'ImportDeclaration' || node.type === 'ExportNamedDeclaration' || node.type === 'ExportAllDeclaration') {
      const erased = node.specifiers?.length > 0 && node.specifiers.every((one) => one.importKind === 'type' || one.exportKind === 'type');
      if (node.source && !erased) found.add(stringValue(node.source));
      return;
    }
    const required = node.type === 'CallExpression' && node.callee.type === 'Identifier' && node.callee.name === 'require';
    if (node.type !== 'ImportExpression' && !required) return;
    const way = [...ancestors, node];
    if (!way.some((one, at) => lazyOnly(one, way[at + 1]))) found.add(stringValue(required ? node.arguments[0] : node.source));
  });
  found.delete(null);
  return found;
}

test('regression: the text reader and the parser agree on every module of the app and the packages', () => {
  const parse = loadParser(root);
  const unlike = [];
  let read = 0;
  let specifiers = 0;
  for (const dir of ['frontend/src', 'packages']) {
    for (const path of collectSourceFiles(resolve(root, dir), { match: /\.(?:tsx?|jsx?|mjs)$/, skipDirs: SKIP_DIRS })) {
      const file = relative(root, path).replaceAll('\\', '/');
      if (/\.(?:test|spec)\.|\.d\.ts$/.test(file) || !/^frontend\/|^packages\/[^/]+\/src\//.test(file)) continue;
      const source = readFileSync(path, 'utf8');
      // Those with an `import()` or `require()`: it can stand anywhere in the code, past any string, where an import stands first.
      if (!/\b(?:import|require)\s*\(/.test(source)) continue;
      const text = new Set(readModule(source).reaches.map(({ specifier }) => specifier));
      const parsed = parse(path, source);
      const tree = taken(parsed.program);
      read += 1;
      specifiers += tree.size;
      const named = new Set(moduleReaches(parsed).map(({ specifier }) => specifier)); // with the types: naming one too many is safe
      for (const one of tree) if (!text.has(one)) unlike.push(`${file}: does not see '${one}'`);
      for (const one of text) if (!named.has(one)) unlike.push(`${file}: sees '${one}', which is not imported`);
    }
  }
  assert.deepEqual(unlike, []);
  assert.ok(read > 100 && specifiers > 500, `only ${read} files with ${specifiers} imports were compared`);
});

test('the parser\'s side of that comparison leaves out a type and the browser\'s import, and nothing else', () => {
  const { program } = loadParser(root)('a.ts', "import type { T } from './t';\nimport { type U } from './u';\nimport { b } from './b';\nexport * from './c';\nconst A = dynamic(() => import('./d'), { ssr: false, loading: () => import('./e') });\nrequire('./f');");
  assert.deepEqual([...taken(program)], ['./b', './c', './e', './f']);
});
