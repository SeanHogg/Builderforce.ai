/**
 * What counts as an import of a built file, pinned. Plain node:test; needs an install that has the parser.
 */
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { builtImports, runtimeImports } from './builtImports.mjs';
import { loadParser } from './oxcParse.mjs';

const parse = loadParser(resolve(dirname(fileURLToPath(import.meta.url)), '..', '..'));
const imports = (text, file = 'a.js') => runtimeImports(parse(file, text)).map(({ specifier, dynamic }) => `${specifier}${dynamic ? ' (dynamic)' : ''}`);

test('regression: a require under the name a bundler or createRequire gives it is an import', () => {
  assert.deepEqual(imports('import { n as __require } from "./chunk.js"; __require("one"); __require$1(`two`);'), ['./chunk.js', 'one (dynamic)', 'two (dynamic)']);
  assert.deepEqual(imports('const requireAddon = createRequire(import.meta.url); requireAddon("three");'), ['three (dynamic)']);
  assert.deepEqual(imports('var req; req = createRequire(import.meta.url); req("four"); createRequire(import.meta.url)("five");'), ['four (dynamic)', 'five (dynamic)']);
  assert.deepEqual(imports('const require = createRequire(import.meta.url); require("six");'), ['six (dynamic)']);
});

test('static and dynamic imports are told apart; types, quoted code, other calls and variables are not imports', () => {
  assert.deepEqual(imports('import a from "one"; await import("two");'), ['one', 'two (dynamic)']);
  assert.deepEqual(imports('import type { A } from "types";', 'a.ts'), []);
  assert.deepEqual(imports('const text = "import x from \'quoted\'"; load("other"); __require(name); import(name);'), []);
});

test('regression: extensions are read as well as dist, each with its own manifest, without their tests', () => {
  const root = mkdtempSync(join(tmpdir(), 'built-imports-'));
  try {
    const add = (path, text) => {
      mkdirSync(dirname(join(root, path)), { recursive: true });
      writeFileSync(join(root, path), text);
    };
    add('dist/a.js', 'import "one";');
    add('dist/a.d.ts', 'import "types";');
    add('extensions/chat/package.json', '{ "name": "chat" }');
    add('extensions/chat/src/index.ts', 'import two from "two";');
    add('extensions/chat/src/index.test.ts', 'import "vitest";');
    for (const name of ['test-harness', 'reactions.test-helpers', 'target-test-helpers']) add(`extensions/chat/src/${name}.ts`, 'import "vitest";');
    add('extensions/chat/test/setup.ts', 'import "vitest";');
    add('extensions/plain/index.ts', 'import "three";');
    const found = builtImports(root, parse).map(({ file, imports: [{ specifier }], extension }) => [file, specifier, extension?.name ?? null]);
    assert.deepEqual(found, [
      ['dist/a.js', 'one', null],
      ['extensions/chat/src/index.ts', 'two', 'chat'],
      ['extensions/plain/index.ts', 'three', null],
    ]);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
