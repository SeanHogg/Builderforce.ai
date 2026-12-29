/**
 * The built-output import scan behind `check-publishable-deps.mjs`, pinned. Run with plain `node --test`.
 */
import assert from 'node:assert/strict';
import { dirname, resolve } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { bareImports, confirmedImports, packageNameOf, staticBuiltinImports, undeclaredImports } from './distImports.mjs';
import { loadParser } from './oxcParse.mjs';

const pkg = { dependencies: { 'mp4-muxer': '^5' }, peerDependencies: { 'onnxruntime-web': '>=1', '@scope/peer': '*' } };
const parse = loadParser(resolve(dirname(fileURLToPath(import.meta.url)), '..', '..'));

test('package names collapse subpaths, scoped and unscoped', () => {
  assert.equal(packageNameOf('onnxruntime-web/webgpu'), 'onnxruntime-web');
  assert.equal(packageNameOf('@webdit/runtime/nn'), '@webdit/runtime');
});

test('every import form is seen; relative paths and builtins are not', () => {
  const src = [
    'import a from "mp4-muxer";',
    "import 'side-effect';",
    'export * from "@webdit/runtime";',
    'const m = await import("onnxruntime-web/webgpu");',
    'const r = require("left-pad");',
    'import fs from "node:fs";',
    'import p from "path";',
    'import x from "./chunk-ABC.mjs";',
  ].join('\n');
  assert.deepEqual([...bareImports(src)].sort(), ['@webdit/runtime', 'left-pad', 'mp4-muxer', 'onnxruntime-web', 'side-effect']);
});

test('declared dependencies and peers pass; a leaked private package fails', () => {
  const src = 'import "mp4-muxer"; import("onnxruntime-web/webgpu"); import("@webdit/runtime");';
  assert.deepEqual(undeclaredImports(src, pkg), ['@webdit/runtime']);
});

test('the parser clears an import quoted in a string and keeps every real one', () => {
  const src = [
    'const fix = "import { a } from \'@quoted/pkg\' and call it";',
    'import "@static/pkg/sub";',
    'const m = import("@dynamic/pkg");',
    'const r = require("left-pad");',
  ].join('\n');
  const suspects = undeclaredImports(src, {});
  assert.deepEqual(suspects, ['@dynamic/pkg', '@quoted/pkg', '@static/pkg', 'left-pad']);
  assert.deepEqual(confirmedImports(suspects, parse('dist.mjs', src)), ['@dynamic/pkg', '@static/pkg', 'left-pad']);
});

test('declaration imports, augmentations and type references survive confirmation', () => {
  const src = [
    '/// <reference types="@private/types" />',
    'import type { A } from "@private/type";',
    'export type B = import("@private/import").Type;',
    'declare module "@private/augment" { interface User {} }',
    'export type { C } from "@private/export";',
    'export\n * from "@private/star";',
    'import D = require("@private/require");',
  ].join('\n');
  assert.deepEqual(confirmedImports(undeclaredImports(src, {}), parse('index.d.ts', src)), [
    '@private/augment', '@private/export', '@private/import', '@private/require', '@private/star', '@private/type', '@private/types',
  ]);
  const ambient = 'declare module "provided" {}';
  assert.deepEqual(confirmedImports(undeclaredImports(ambient, {}), parse('ambient.d.ts', ambient)), []);
});

test('CommonJS module.require and literal templates are package imports', () => {
  const src = '/* @__PURE__ */ module.require("one"); require(/* dependency */ `two`);';
  assert.deepEqual(confirmedImports(undeclaredImports(src, {}), parse('dist.cjs', src)), ['one', 'two']);
});

test('a declared @types package satisfies a reference directive only', () => {
  const src = '/// <reference types="example" />\n';
  const manifest = { dependencies: { '@types/example': '1.0.0' } };
  assert.deepEqual(undeclaredImports(src, manifest), []);
  assert.deepEqual(undeclaredImports(src + 'import "example";', manifest), ['example']);
});

test('an explicit allowlist admits a named package', () => {
  assert.deepEqual(undeclaredImports('import "left-pad";', pkg, ['left-pad']), []);
});

test('a quoted import in a doc comment, or code after a bare from/import token, is not a package import', () => {
  const doc = '/**\n *   import { x } from \'@self/pkg/server\';\n */\nexport declare const y: number;';
  assert.deepEqual([...bareImports(doc)], []);
  const minified = 'var a={from:"x"};function f(){return import"a"+g(e,{checkoutEveryNms:r,blockClass:s=".x"})}';
  assert.deepEqual([...bareImports(minified)].sort(), ['a']);
});

test('regression (next build "Can\'t resolve \'module\'"): static builtin imports in ESM output are seen, bare or node:-prefixed', () => {
  const src = [
    '// src/handOffParallelism.ts',
    'import nodeModule from "module";',
    "import { readFile } from 'node:fs/promises';",
    'import "node:path";',
    'export * from "url";',
    'import {\n  a,\n  b\n} from "os";',
    'import { x } from "./chunk-ABC.mjs";',
    'import React from "react";',
  ].join('\n');
  assert.deepEqual(staticBuiltinImports(src), ['module', 'node:fs/promises', 'node:path', 'os', 'url']);
});

test('builtins named inside strings or non-import statements are not static imports', () => {
  const src = [
    'const cmd = `node -e "require(\'fs\').mkdirSync(1)"`;',
    'export const KEY = "path";',
    'var m = __toESM(require("module"), 1);',
    ' * import fs from "fs";',
  ].join('\n');
  assert.deepEqual(staticBuiltinImports(src), []);
});
