/**
 * The root lockfile's per-importer reader (`pnpmLockfile.mjs`), pinned. Plain node:test; run by api's `npm run check`.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  EXACT_VERSION, dependencySnapshots, importerBlock, importerBlocks, lockSection, lockedImporterVersion, reachableSnapshots,
} from './pnpmLockfile.mjs';

const LOCK = [
  "lockfileVersion: '9.0'",
  '',
  'importers:',
  '',
  '  .: {}',
  '',
  '  frontend:',
  '    devDependencies:',
  '      wrangler:',
  '        specifier: ^4.70.0',
  '        version: 4.73.0(@cloudflare/workers-types@4.20260101.0)',
  "      '@seanhogg/builderforce-sdk':",
  '        specifier: workspace:*',
  '        version: link:../packages/sdk',
  '',
  '  packages/sdk:',
  '    dependencies:',
  '      wrangler:',
  '        specifier: ^4.60.0',
  '        version: 4.60.1',
  '',
  'packages:',
  '',
  '  wrangler@4.60.1:',
  '    resolution: {integrity: sha512-x}',
].join('\r\n');

test('slices one importer, stopping at the next importer or section', () => {
  const block = importerBlock(LOCK, 'frontend');
  assert.ok(block.includes('4.73.0'));
  assert.ok(!block.includes('4.60.1'));
  assert.ok(importerBlock(LOCK, 'packages/sdk').includes('4.60.1'));
  assert.ok(!importerBlock(LOCK, 'packages/sdk').includes('resolution'));
  assert.equal(importerBlock(LOCK, 'api'), null);
  assert.equal(importerBlock('lockfileVersion: 9\n', 'frontend'), null);
});

test('reads an exact registry version per importer, peer suffix dropped; a workspace link is not one', () => {
  assert.equal(lockedImporterVersion(LOCK, 'wrangler', 'frontend'), '4.73.0');
  assert.equal(lockedImporterVersion(LOCK, 'wrangler', 'packages/sdk'), '4.60.1');
  assert.equal(lockedImporterVersion(LOCK, '@seanhogg/builderforce-sdk', 'frontend'), null);
  assert.equal(lockedImporterVersion(LOCK, 'wrangler', 'api'), null);
});

test('EXACT_VERSION accepts a registry version only', () => {
  assert.ok(EXACT_VERSION.test('2026.11.5'));
  assert.ok(EXACT_VERSION.test('1.0.0-rc.5'));
  assert.ok(!EXACT_VERSION.test('^1.0.0'));
  assert.ok(!EXACT_VERSION.test('link:../packages/sdk'));
  assert.ok(!EXACT_VERSION.test('4.73.0(@cloudflare/workers-types@4.20260101.0)'));
});

test('importerBlocks: each named importer once, sorted, null when absent', () => {
  const blocks = importerBlocks(LOCK, ['packages/sdk', 'frontend', 'packages/sdk', 'api']);
  assert.deepEqual(blocks.map(([importer]) => importer), ['api', 'frontend', 'packages/sdk']);
  assert.equal(blocks[0][1], null);
  assert.equal(blocks[1][1], importerBlock(LOCK, 'frontend'));
  assert.ok(blocks[2][1].includes('4.60.1'));
});

const GRAPH = [
  "lockfileVersion: '9.0'",
  '',
  'patchedDependencies:',
  '  left-pad@1.0.0:',
  '    hash: abc',
  '    path: packages/a/patches/left-pad@1.0.0.patch',
  '',
  'importers:',
  '',
  '  packages/a:',
  '    dependencies:',
  "      '@x/lib':",
  '        specifier: ^1.0.0',
  '        version: 1.2.0(zod@4.6.7)',
  '      ts6:',
  '        specifier: npm:@typescript/typescript6@6.0.2',
  "        version: '@typescript/typescript6@6.0.2'",
  '      sibling:',
  '        specifier: workspace:*',
  '        version: link:../b',
  '',
  '  packages/b:',
  '    devDependencies:',
  '      other:',
  '        specifier: ^2.0.0',
  '        version: 2.0.0',
  '',
  'packages:',
  '',
  "  '@x/lib@1.2.0':",
  '    resolution: {integrity: sha512-x}',
  '',
  'snapshots:',
  '',
  "  '@typescript/typescript6@6.0.2': {}",
  '',
  "  '@x/lib@1.2.0(zod@4.6.7)':",
  '    dependencies:',
  '      deep: 3.1.0',
  '      zod: 4.6.7',
  '    optionalDependencies:',
  "      '@x/native': 1.0.0",
  '    transitivePeerDependencies:',
  '      - supports-color',
  '',
  "  '@x/native@1.0.0':",
  '    optional: true',
  '',
  '  deep@3.1.0: {}',
  '',
  '  other@2.0.0: {}',
  '',
  '  zod@4.6.7: {}',
].join('\n');

test('reachableSnapshots follows importer dependencies transitively, aliases and peers included, links not', () => {
  const keys = reachableSnapshots(GRAPH, ['packages/a']).map(([key]) => key);
  assert.deepEqual(keys, ['@typescript/typescript6@6.0.2', '@x/lib@1.2.0(zod@4.6.7)', '@x/native@1.0.0', 'deep@3.1.0', 'zod@4.6.7']);
  assert.deepEqual(reachableSnapshots(GRAPH, ['packages/b']), [['other@2.0.0', '{}']]);
  assert.deepEqual(reachableSnapshots(GRAPH, ['missing']), []);
  assert.deepEqual(reachableSnapshots(GRAPH.replace(/\n/g, '\r\n'), ['packages/a']), reachableSnapshots(GRAPH, ['packages/a']));
});

test('dependencySnapshots follows only the named dependencies, and refuses one that is not locked', () => {
  assert.deepEqual(dependencySnapshots(GRAPH, 'packages/a', ['@x/lib']).map(([key]) => key), ['@x/lib@1.2.0(zod@4.6.7)', '@x/native@1.0.0', 'deep@3.1.0', 'zod@4.6.7']);
  assert.throws(() => dependencySnapshots(GRAPH, 'packages/a', ['sibling']), /does not lock sibling/);
});

test('regression: a transitive version bump changes the reachable snapshots; another importer\'s change does not', () => {
  const before = reachableSnapshots(GRAPH, ['packages/a']);
  const transitive = GRAPH.replace('      deep: 3.1.0', '      deep: 3.1.1').replace('  deep@3.1.0: {}', '  deep@3.1.1: {}');
  assert.notDeepEqual(reachableSnapshots(transitive, ['packages/a']), before);
  const unrelated = GRAPH.replace(/2\.0\.0/g, '2.0.1');
  assert.deepEqual(reachableSnapshots(unrelated, ['packages/a']), before);
});

test('lockSection returns one top-level section, or null', () => {
  assert.equal(lockSection(GRAPH, 'patchedDependencies'), '  left-pad@1.0.0:\n    hash: abc\n    path: packages/a/patches/left-pad@1.0.0.patch');
  assert.equal(lockSection(GRAPH, 'overrides'), null);
});

test('regression: a change to another importer leaves the named importers\' blocks unchanged', () => {
  const other = LOCK.replace('4.60.1\r\n\r\npackages:', '4.60.2\r\n\r\npackages:');
  assert.notEqual(other, LOCK);
  assert.deepEqual(importerBlocks(other, ['frontend']), importerBlocks(LOCK, ['frontend']));
  assert.notDeepEqual(importerBlocks(other, ['packages/sdk']), importerBlocks(LOCK, ['packages/sdk']));
});
