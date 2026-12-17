import { expect, test } from '@playwright/test';
import { isBare, rewriteSpecifiers } from './rewrite';
import { extensionlessTarget, fromFsUrl, pickExport, splitSpecifier, toFsUrl } from './resolve';
import { join } from 'node:path';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { isInside, pageShell } from './moduleServer';

const resolve = (specifier: string): string | undefined => (specifier.startsWith('@x/') || specifier === 'react' ? `/@fs/pkg/${specifier}.js` : undefined);

test('isBare tells packages from relative, absolute and URL specifiers', () => {
  expect(['react', '@scope/pkg', '@scope/pkg/sub'].map(isBare)).toEqual([true, true, true]);
  expect(['./a.js', '../a.js', '/abs.js', 'https://x/y.js', 'data:text/javascript,1', 'node:fs', 'blob:abc'].map(isBare)).toEqual([false, false, false, false, false, false, false]);
});

test('rewriteSpecifiers rewrites static, side-effect and dynamic bare imports only', () => {
  const source = [
    "import a, { b } from 'react';",
    'export * from "@x/one";',
    "import '@x/side';",
    "const lazy = await import('@x/lazy');",
    "import local from './local.js';",
    "import unknown from 'not-resolvable';",
  ].join('\n');
  expect(rewriteSpecifiers(source, resolve)).toBe([
    "import a, { b } from '/@fs/pkg/react.js';",
    'export * from "/@fs/pkg/@x/one.js";',
    "import '/@fs/pkg/@x/side.js';",
    "const lazy = await import('/@fs/pkg/@x/lazy.js');",
    "import local from './local.js';",
    "import unknown from 'not-resolvable';",
  ].join('\n'));
});

test('rewriteSpecifiers handles minified and multi-line imports and is idempotent', () => {
  const minified = 'import{a as b}from"react";export{c}from"@x/c";';
  const once = rewriteSpecifiers(minified, resolve);
  expect(once).toBe('import{a as b}from"/@fs/pkg/react.js";export{c}from"/@fs/pkg/@x/c.js";');
  expect(rewriteSpecifiers(once, resolve)).toBe(once);
  expect(rewriteSpecifiers("import {\n  a,\n  b,\n} from 'react';", resolve)).toContain("from '/@fs/pkg/react.js'");
});

test('splitSpecifier separates the package name from its subpath', () => {
  expect(splitSpecifier('react')).toEqual({ name: 'react', subpath: '.' });
  expect(splitSpecifier('@seanhogg/bfi-web/wasm-url')).toEqual({ name: '@seanhogg/bfi-web', subpath: './wasm-url' });
  expect(splitSpecifier('pkg/deep/file.js')).toEqual({ name: 'pkg', subpath: './deep/file.js' });
});

test('pickExport follows subpath maps and the first matching condition', () => {
  const field = {
    '.': { types: './i.d.ts', import: './i.mjs', require: './i.cjs' },
    './bfi': { types: './b.d.ts', default: './b.js' },
    './nested': { node: './n-node.js', import: { default: './n.mjs' } },
  };
  expect(pickExport(field, '.')).toBe('./i.mjs');
  expect(pickExport(field, './bfi')).toBe('./b.js');
  expect(pickExport(field, './nested')).toBe('./n.mjs');
  expect(pickExport(field, './missing')).toBeUndefined();
  expect(pickExport('./main.js', '.')).toBe('./main.js');
  expect(pickExport({ import: './x.mjs', default: './x.js' }, '.')).toBe('./x.mjs');
  expect(pickExport(undefined, '.')).toBeUndefined();
});

test('fs URLs round-trip, for a Windows drive path and a POSIX path', () => {
  expect(toFsUrl('C:\\code\\a b\\x.js')).toBe('/@fs/C:/code/a b/x.js');
  expect(fromFsUrl('/@fs/C:/code/a%20b/x.js')).toBe('C:/code/a b/x.js');
  expect(fromFsUrl(toFsUrl('/home/u/x.js'))).toBe('/home/u/x.js');
  expect(fromFsUrl('/pages/x.mjs')).toBeUndefined();
});

test('isInside refuses a sibling that merely shares a prefix', () => {
  const root = join('/repo', 'a');
  expect(isInside(join('/repo', 'a', 'b.js'), [root])).toBe(true);
  expect(isInside(root, [root])).toBe(true);
  expect(isInside(join('/repo', 'ab', 'b.js'), [root])).toBe(false);
});

test('pageShell loads the named page module and surfaces failures on window.perfError', () => {
  const html = pageShell('knowledge');
  expect(html).toContain("import('/pages/knowledge.mjs')");
  expect(html).toContain('window.perfError');
});

test('extensionlessTarget maps an extensionless module path to its .js file or directory index', () => {
  const dir = mkdtempSync(join(tmpdir(), 'bf-perf-ext-'));
  try {
    writeFileSync(join(dir, 'Options.js'), '');
    mkdirSync(join(dir, 'parser'));
    writeFileSync(join(dir, 'parser', 'index.js'), '');
    expect(extensionlessTarget(join(dir, 'Options'))).toBe(join(dir, 'Options.js'));
    expect(extensionlessTarget(join(dir, 'parser'))).toBe(join(dir, 'parser', 'index.js'));
    expect(extensionlessTarget(join(dir, 'Options.js'))).toBeUndefined();
    expect(extensionlessTarget(join(dir, 'missing'))).toBeUndefined();
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('pickExport takes the first resolving entry of an exports fallback array', () => {
  const field = { '.': [{ import: { types: './t.d.mts', default: './dist/x.mjs' }, default: './dist/x.umd.js' }, './dist/x.umd.js'], './package.json': './package.json' };
  expect(pickExport(field, '.')).toBe('./dist/x.mjs');
  expect(pickExport([{ require: './x.cjs' }, './x.js'], '.')).toBe('./x.js');
});
