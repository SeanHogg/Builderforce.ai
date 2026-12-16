/**
 * The pre-push install check (`prePushInstall.mjs`) against the ONE root lockfile, pinned. Plain node:test; run by api's
 * `npm run check`. The lockfiles here are JSON (valid YAML) read through a stand-in `yaml` package, so the test needs no
 * install.
 */
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { after, test } from 'node:test';
import { importerOf, installIssues } from './prePushInstall.mjs';

const roots = [];
after(() => roots.forEach((dir) => rmSync(dir, { recursive: true, force: true })));

function workspace({ wanted, had }) {
  const root = mkdtempSync(join(tmpdir(), 'pre-push-install-'));
  roots.push(root);
  const put = (path, content) => {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), typeof content === 'string' ? content : JSON.stringify(content));
  };
  put('node_modules/yaml/package.json', { name: 'yaml', main: 'index.js' });
  put('node_modules/yaml/index.js', 'module.exports = { parse: JSON.parse };');
  put('frontend/package.json', { name: 'frontend' });
  put('frontend/node_modules/.bin/.keep', '');
  put('node_modules/.modules.yaml', '{}');
  put('node_modules/.pnpm/lock.yaml', { importers: had });
  put('pnpm-lock.yaml', { importers: wanted });
  // The lockfile is newer than the install, so the importers are compared.
  const later = new Date(Date.now() + 60_000);
  utimesSync(join(root, 'pnpm-lock.yaml'), later, later);
  return root;
}

const FRONTEND = { dependencies: { react: { specifier: '^19.0.0', version: '19.2.0' } } };

test('importerOf keys a project by its POSIX directory, the root by "."', () => {
  const doc = { importers: { '.': { a: 1 }, 'clients/vscode': { b: 2 } } };
  assert.deepEqual(importerOf(doc, 'clients\\vscode'), { b: 2 });
  assert.deepEqual(importerOf(doc, './clients/vscode/'), { b: 2 });
  assert.deepEqual(importerOf(doc, ''), { a: 1 });
  assert.equal(importerOf(undefined, 'x'), undefined);
});

test('regression: single root pnpm workspace (2026-12-16) — a project never installed names the root install as the fix', () => {
  const root = workspace({ wanted: { frontend: FRONTEND }, had: { frontend: FRONTEND } });
  assert.match(installIssues(root, 'api').missing, /^api: no node_modules\/\.bin; run pnpm install at the repo root$/);
});

test('regression: single root pnpm workspace (2026-12-16) — staleness compares the project importer of the ROOT lockfile', () => {
  const current = workspace({ wanted: { frontend: FRONTEND, api: { a: 1 } }, had: { frontend: FRONTEND, api: { a: 0 } } });
  assert.deepEqual(installIssues(current, 'frontend'), {}, 'another importer changing does not make this one stale');
  const bumped = { dependencies: { react: { specifier: '^19.1.0', version: '19.2.1' } } };
  const stale = workspace({ wanted: { frontend: bumped }, had: { frontend: FRONTEND } });
  assert.match(installIssues(stale, 'frontend').stale, /run pnpm install at the repo root/);
});
