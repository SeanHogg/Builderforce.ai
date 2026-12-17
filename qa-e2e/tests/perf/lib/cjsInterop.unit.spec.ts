import { expect, test } from '@playwright/test';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { commonJsAsEsm, isCommonJs, namedExportsOf } from './cjsInterop';

test('isCommonJs tells CommonJS from ES modules', () => {
  expect(isCommonJs("'use strict';\nexports.createCheckers = createCheckers;")).toBe(true);
  expect(isCommonJs("const x = require('./x');\nmodule.exports = x;")).toBe(true);
  expect(isCommonJs("import {a} from './a';\nconst s = 'require(x)';")).toBe(false);
  expect(isCommonJs('export const a = 1;')).toBe(false);
  expect(isCommonJs('const plain = 1;')).toBe(false);
});

test('commonJsAsEsm re-exports the default and each named export of a CommonJS file', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'bf-perf-cjs-'));
  try {
    writeFileSync(join(dir, 'dep.js'), 'exports.twice = (n) => n * 2;');
    writeFileSync(join(dir, 'lib.js'), "'use strict';\nconst dep = require('./dep');\nexports.createCheckers = dep.twice;\nexports.version = '1';");
    expect(namedExportsOf(join(dir, 'lib.js')).sort()).toEqual(['createCheckers', 'version']);
    const esm = commonJsAsEsm(join(dir, 'lib.js'));
    expect(esm).toMatch(/export\s*\{[^}]*createCheckers/);
    expect(esm).toMatch(/export\s*\{[^}]*default/);
    expect(esm).not.toMatch(/\brequire\(['"]\.\/dep['"]\)/);
    writeFileSync(join(dir, 'ts.js'), "Object.defineProperty(exports, '__esModule', { value: true });\nexports.default = 'D';\nexports.createCheckers = 1;");
    const dataUrl = `data:text/javascript,${encodeURIComponent(commonJsAsEsm(join(dir, 'ts.js')))}`;
    await import(dataUrl).then((ns: { default: unknown; createCheckers: unknown }) => {
      expect(ns.default).toBe('D');
      expect(ns.createCheckers).toBe(1);
    });
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
