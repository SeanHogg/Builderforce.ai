/**
 * The shared hosted-package helpers, pinned. Run with plain `node --test`.
 */
import assert from 'node:assert/strict';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { hostedPackageConfig, isBare, peersFromHost, sourcePackageDependencyNames } from './sourcePackages.mjs';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

test('regression: isBare accepts package names only', () => {
  for (const id of ['react', '@scope/pkg', 'pkg/sub']) assert.equal(isBare(id), true, id);
  for (const id of ['./a', '../a', '/abs', 'C:/x', 'node:fs', 'virtual:x', '\0v']) assert.equal(isBare(id), false, id);
});

test('regression: peersFromHost covers design-system, not just a hand list', async () => {
  const plugin = peersFromHost(REPO);
  const seen = [];
  const ctx = { resolve: async (source, importer) => (seen.push([source, importer]), 'resolved') };
  const importer = path.join(REPO, 'packages', 'design-system', 'src', 'react', 'Icon.test.tsx');
  assert.equal(await plugin.resolveId.call(ctx, 'react', importer, {}), 'resolved');
  assert.equal(seen[0][1], path.join(REPO, 'frontend', 'package.json'));
});

test('peersFromHost leaves outside importers and relative imports alone', async () => {
  const plugin = peersFromHost(REPO);
  const ctx = { resolve: async () => 'resolved' };
  assert.equal(await plugin.resolveId.call(ctx, 'react', path.join(REPO, 'frontend', 'src', 'a.ts'), {}), null);
  assert.equal(await plugin.resolveId.call(ctx, './x', path.join(REPO, 'packages', 'stage3d', 'src', 'a.ts'), {}), null);
});

test('regression: stage3d dependencies (troika-three-text) are listed for the host', () => {
  assert.ok(sourcePackageDependencyNames(REPO).includes('troika-three-text'));
});

test('hostedPackageConfig pins the drive letter and aliases from the registry', () => {
  const config = hostedPackageConfig(path.join(REPO, 'packages', 'stage3d'), { globals: true });
  assert.equal(config.test.globals, true);
  assert.equal(config.plugins.length, 1);
  assert.ok(config.resolve.alias.length > 1);
});
