/**
 * The single-workspace guard's rules (`check-single-workspace.mjs`), pinned. Plain node:test; run by api's
 * `npm run check` (api/scripts/checks.manifest.mjs).
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { singleWorkspaceProblems } from './check-single-workspace.mjs';

const PATTERNS = ['api', 'agent-runtime', 'clients/vscode', 'packages/*', '!**/node_modules/**', '!agent-runtime/vendor/**', '!clients/vscode/analyzers'];

function run(files, manifests = {}) {
  return singleWorkspaceProblems({
    files,
    patterns: PATTERNS,
    readManifest: (file) => manifests[file] ?? {},
  }).map(({ rule, file }) => `${rule}: ${file}`);
}

test('a clean tree has no findings', () => {
  assert.deepEqual(run(
    ['package.json', 'pnpm-lock.yaml', 'pnpm-workspace.yaml', 'api/package.json', 'packages/a/package.json',
      'clients/vscode/analyzers/package.json', 'clients/vscode/analyzers/package-lock.json', 'api/container/package.json',
      'agent-runtime/package.json', 'agent-runtime/test/jest-shim-package/package.json'],
    {
      'packages/a/package.json': { devDependencies: { '@x/b': 'workspace:*', react: '^19.0.0' } },
      'agent-runtime/package.json': { devDependencies: { jest: 'file:test/jest-shim-package' } },
    },
  ), []);
});

test('regression: a nested lockfile or workspace file is a finding', () => {
  assert.deepEqual(run(['packages/a/pnpm-lock.yaml', 'api/pnpm-workspace.yaml']), [
    'one lockfile: packages/a/pnpm-lock.yaml',
    'one lockfile: api/pnpm-workspace.yaml',
  ]);
});

test('regression: npm lockfiles are findings except the VSIX analyzers', () => {
  assert.deepEqual(run(['docs-site/package-lock.json', 'package-lock.json', 'clients/vscode/analyzers/package-lock.json']), [
    'no npm lockfiles: docs-site/package-lock.json',
    'no npm lockfiles: package-lock.json',
  ]);
});

test('a package.json outside the workspace globs is a finding unless it is a declared outsider', () => {
  assert.deepEqual(run(['tools/new/package.json', 'api/qa-container/package.json']), ['every project is a member: tools/new/package.json']);
});

test('regression: a member manifest with a pnpm field or packageManager is a finding', () => {
  assert.deepEqual(run(['api/package.json'], { 'api/package.json': { pnpm: { overrides: {} }, packageManager: 'pnpm@10.23.0' } }), [
    'settings live at the root: api/package.json',
    'settings live at the root: api/package.json',
  ]);
});

test('regression: a link: or file: dependency is a finding, except the jest shim', () => {
  assert.deepEqual(run(['packages/a/package.json', 'agent-runtime/package.json'], {
    'packages/a/package.json': { dependencies: { '@x/b': 'link:../b' }, peerDependencies: { '@x/c': 'file:../c' } },
    'agent-runtime/package.json': { devDependencies: { jest: 'file:test/jest-shim-package', '@x/tui': 'link:../packages/tui' } },
  }), [
    'local packages by name: packages/a/package.json',
    'local packages by name: packages/a/package.json',
    'local packages by name: agent-runtime/package.json',
  ]);
});

test('node_modules, agent-runtime/vendor and the VSIX build output are never inspected', () => {
  assert.deepEqual(run([
    'packages/a/node_modules/x/package.json', 'packages/a/node_modules/x/pnpm-lock.yaml',
    'agent-runtime/vendor/a2ui/specification/0.8/eval/pnpm-lock.yaml', 'clients/vscode/out/analyzers/package.json',
  ]), []);
});
