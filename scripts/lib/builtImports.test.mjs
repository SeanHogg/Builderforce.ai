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

test('regression: an import whose names are all types is not an import', () => {
  assert.deepEqual(imports('import { type A, type B as C } from "types"; import { type D } from "more";', 'a.ts'), []);
});

test('regression: mixed, empty and side-effect imports are kept, as is a second, value import of a type source', () => {
  const text = [
    'import { type A, b } from "named";',
    'import c, { type D } from "default";',
    'import {} from "empty";',
    'import "effect";',
    'import { type E } from "twice";',
    'import { f } from "twice";',
  ].join('\n');
  assert.deepEqual(imports(text, 'a.ts'), ['named', 'default', 'empty', 'effect', 'twice']);
});

/** What `text` imports, without its imports of Node's `module` itself. */
const required = (text, file) => imports(text, file).filter((found) => !/^(node:)?module( \(dynamic\))?$/.test(found));

test('regression: module.createRequire is followed through a default or namespace import and a require of module', () => {
  assert.deepEqual(required('import module from "node:module"; const r = module.createRequire(import.meta.url); r("one");'), ['one (dynamic)']);
  assert.deepEqual(required('import * as m from "module"; m.createRequire(import.meta.url)("two"); m["createRequire"](u)("three");'), ['two (dynamic)', 'three (dynamic)']);
  assert.deepEqual(required('import { default as m } from "node:module"; const r = m.createRequire(u); r("four");'), ['four (dynamic)']);
  assert.deepEqual(required('const m = require("node:module"); const n = m; const r = n.createRequire(u); r("five");'), ['five (dynamic)']);
  assert.deepEqual(required('const r = require("module").createRequire(u); r("six");'), ['six (dynamic)']);
});

test('regression: createRequire is followed under another name', () => {
  assert.deepEqual(required('import { createRequire as make } from "node:module"; const r = make(u); r("one"); make(u)("two");'), ['one (dynamic)', 'two (dynamic)']);
  assert.deepEqual(required('const { createRequire: make } = require("module"); make(u)("three");'), ['three (dynamic)']);
  assert.deepEqual(required('const { createRequire: make } = await import("node:module"); make(u)("four");'), ['four (dynamic)']);
  assert.deepEqual(required('import m from "node:module"; const make = m.createRequire; const again = make; again(u)("five");'), ['five (dynamic)']);
});

test('a createRequire that is not Node\'s module\'s, and a same name from elsewhere, are not followed', () => {
  assert.deepEqual(required('other.createRequire(u)("one"); module.createRequire(u)("two");'), []);
  assert.deepEqual(required('import { createRequire as make } from "other"; make(u)("three");'), ['other']);
});

test('regression: the launcher, extensions and dist are read, each extension with its own manifest, without their tests', () => {
  const root = mkdtempSync(join(tmpdir(), 'built-imports-'));
  try {
    const add = (path, text) => {
      mkdirSync(dirname(join(root, path)), { recursive: true });
      writeFileSync(join(root, path), text);
    };
    add('builderforce.mjs', '#!/usr/bin/env node\nimport "launched";');
    add('other.mjs', 'import "unread";');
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
      ['builderforce.mjs', 'launched', null],
      ['dist/a.js', 'one', null],
      ['extensions/chat/src/index.ts', 'two', 'chat'],
      ['extensions/plain/index.ts', 'three', null],
    ]);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
