/**
 * The root lockfile's per-importer reader (`pnpmLockfile.mjs`), pinned. Plain node:test; run by api's `npm run check`.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { importerBlock, lockedImporterVersion } from './pnpmLockfile.mjs';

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
