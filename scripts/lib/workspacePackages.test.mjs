/**
 * The root pnpm workspace reader (`workspacePackages.mjs`), pinned. Plain node:test; run by api's
 * `npm run check` (api/scripts/checks.manifest.mjs).
 */
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { after, test } from 'node:test';
import {
  findWorkspaceRoot, listWorkspacePackages, matchesWorkspace, parseWorkspaceYaml, readWorkspaceConfig,
  resolveWorkspaceSpec, workspaceGlobRegExp, workspacePackageDirs,
} from './workspacePackages.mjs';

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const scratch = [];
after(() => scratch.forEach((dir) => rmSync(dir, { recursive: true, force: true })));

function tree(files) {
  const root = mkdtempSync(join(tmpdir(), 'workspace-packages-'));
  scratch.push(root);
  for (const [path, content] of Object.entries(files)) {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), typeof content === 'string' ? content : JSON.stringify(content));
  }
  return root;
}

test('parses lists, maps, scalars, quotes and comments', () => {
  const config = parseWorkspaceYaml([
    '# header',
    'packages:',
    "  - 'packages/*'",
    '  - "!**/node_modules/**"   # trailing comment',
    '  - api',
    '',
    'overrides:',
    "  'vite@>=8 <8.3.3': ^8.3.3",
    '  sharp: 0.35.5',
    "  d3-sankey>d3-array: '^3.2.4'",
    'minimumReleaseAge: 2880',
    "minimumReleaseAgeExclude:\r",
    "  - '@seanhogg/*'",
  ].join('\n'));
  assert.deepEqual(config.packages, ['packages/*', '!**/node_modules/**', 'api']);
  assert.deepEqual(config.overrides, { 'vite@>=8 <8.3.3': '^8.3.3', sharp: '0.35.5', 'd3-sankey>d3-array': '^3.2.4' });
  assert.equal(config.minimumReleaseAge, '2880');
  assert.deepEqual(config.minimumReleaseAgeExclude, ['@seanhogg/*']);
});

test('rejects YAML it does not understand rather than guessing', () => {
  assert.throws(() => parseWorkspaceYaml('  - orphan\n'), /before any key/);
  assert.throws(() => parseWorkspaceYaml('packages:\n  - a\n  b: c\n'), /mixes a list and a map/);
  assert.throws(() => parseWorkspaceYaml('not a pair\n'), /expected "key: value"/);
});

test('globs: * is one segment, ** any number (zero included), x/** also matches x', () => {
  // regression: single root pnpm workspace (2026-12-16) — the local compiler is gone; workspaceGlobRegExp reads the
  // workspace glob through the ONE compiler (packages/code/src/walk/glob.ts). Same assertions.
  const globToRegExp = workspaceGlobRegExp;
  assert.ok(globToRegExp('packages/*').test('packages/sdk'));
  assert.ok(!globToRegExp('packages/*').test('packages/sdk/inner'));
  assert.ok(!globToRegExp('packages/*').test('packages'));
  assert.ok(globToRegExp('**/node_modules/**').test('node_modules'));
  assert.ok(globToRegExp('**/node_modules/**').test('packages/x/node_modules/y'));
  assert.ok(globToRegExp('agent-runtime/vendor/**').test('agent-runtime/vendor'));
  assert.ok(globToRegExp('agent-runtime/vendor/**').test('agent-runtime/vendor/a2ui/renderers/lit'));
  assert.ok(!globToRegExp('agent-runtime/vendor/**').test('agent-runtime/vendorx'));
  assert.ok(globToRegExp('./api').test('api'));
  assert.ok(!globToRegExp('api').test('api-old'));
});

test('regression: workspace globs are case-sensitive and ignore a trailing slash', () => {
  assert.ok(!workspaceGlobRegExp('packages/*').test('Packages/sdk'));
  assert.ok(workspaceGlobRegExp('clients/vscode/').test('clients/vscode'));
});

test('a directory is a project when a positive glob selects it and no negative glob excludes it', () => {
  const patterns = ['packages/*', 'clients/vscode', '!clients/vscode/analyzers', '!**/node_modules/**'];
  assert.equal(matchesWorkspace('packages/sdk', patterns), true);
  assert.equal(matchesWorkspace('clients/vscode', patterns), true);
  assert.equal(matchesWorkspace('clients/vscode/analyzers', patterns), false);
  assert.equal(matchesWorkspace('packages/node_modules', patterns), false);
  assert.equal(matchesWorkspace('clients/chrome', patterns), false);
});

test('lists only selected directories that hold a package.json, never walking node_modules', () => {
  const root = tree({
    'pnpm-workspace.yaml': "packages:\n  - api\n  - 'packages/*'\n  - 'ext/**'\n  - '!packages/skip'\n  - '!**/node_modules/**'\n",
    'api/package.json': { name: 'api' },
    'packages/a/package.json': { name: '@x/a' },
    'packages/skip/package.json': { name: '@x/skip' },
    'packages/crate/Cargo.toml': '',
    'packages/a/node_modules/dep/package.json': { name: 'dep' },
    'ext/one/two/package.json': { name: 'deep' },
    'other/package.json': { name: 'other' },
  });
  assert.deepEqual(listWorkspacePackages(root).map(({ dir, name }) => [dir, name]), [
    ['api', 'api'], ['ext/one/two', 'deep'], ['packages/a', '@x/a'],
  ]);
  assert.equal(workspacePackageDirs(root).get('@x/a'), join(root, 'packages', 'a'));
  assert.equal(workspacePackageDirs(root).has('@x/skip'), false);
});

test('resolves workspace: specifiers by name, alias or path', () => {
  const root = tree({
    'pnpm-workspace.yaml': "packages:\n  - 'packages/*'\n",
    'packages/a/package.json': { name: '@x/a' },
    'packages/b/package.json': { name: 'b' },
  });
  const from = join(root, 'packages', 'b');
  assert.equal(findWorkspaceRoot(from), root);
  assert.equal(resolveWorkspaceSpec(from, '@x/a', 'workspace:*'), join(root, 'packages', 'a'));
  assert.equal(resolveWorkspaceSpec(from, '@x/a', 'workspace:^'), join(root, 'packages', 'a'));
  assert.equal(resolveWorkspaceSpec(from, 'renamed', 'workspace:@x/a@*'), join(root, 'packages', 'a'));
  assert.equal(resolveWorkspaceSpec(from, 'anything', 'workspace:../a'), join(root, 'packages', 'a'));
  assert.equal(resolveWorkspaceSpec(from, 'missing', 'workspace:*'), null);
});

test('the real root workspace lists the projects CI installs', () => {
  const config = readWorkspaceConfig(repoRoot);
  assert.ok(Array.isArray(config.packages), 'pnpm-workspace.yaml declares packages');
  const dirs = new Set(listWorkspacePackages(repoRoot).map(({ dir }) => dir));
  for (const dir of ['api', 'frontend', 'documents', 'docs-site', 'qa-e2e', 'agent-runtime', 'agent-runtime/ui',
    'agent-runtime/extensions/a2a', 'clients/chrome', 'clients/vscode', 'packages/brain-embedded', 'webdit/torch']) {
    assert.ok(dirs.has(dir), `${dir} is a workspace project`);
  }
  // regression: the retired standalone `worker/` package is gone from the workspace (worker.builderforce.ai is the API).
  for (const dir of ['worker', 'clients/vscode/analyzers', 'api/container', 'agent-runtime/test/jest-shim-package']) {
    assert.ok(!dirs.has(dir), `${dir} stays outside the workspace`);
  }
  assert.ok(![...dirs].some((dir) => dir.startsWith('agent-runtime/vendor/')), 'agent-runtime/vendor stays outside');
});
