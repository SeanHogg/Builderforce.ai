/**
 * The .NET runtime bundle mirror's rules (`dotnetRuntimeBundle.mjs`), pinned. Run by `npm run check`
 * (api/scripts/checks.manifest.mjs) with plain `node`.
 */
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';
import {
  DOTNET_BUNDLE_CACHE_CONTROL, DOTNET_BUNDLE_R2_PREFIX, WEBCONTAINERS_PACKAGE, bundleObjectKey, bundleProblems, uploadOrder,
} from './dotnetRuntimeBundle.mjs';
import { lockedImporterVersion } from './pnpmLockfile.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const sha = (text) => createHash('sha256').update(text).digest('hex');

function bundle(files, manifestPatch = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'dotnet-bundle-'));
  for (const [path, text] of Object.entries(files)) {
    mkdirSync(dirname(join(dir, path)), { recursive: true });
    writeFileSync(join(dir, path), text);
  }
  const manifest = { format: 2, entry: '_framework/dotnet.js', files: Object.fromEntries(Object.entries(files).map(([p, t]) => [p, sha(t)])), ...manifestPatch };
  writeFileSync(join(dir, 'manifest.json'), JSON.stringify(manifest));
  return { dir, manifest };
}

test('reads the exact version the frontend lockfile resolved, peer suffix dropped', () => {
  const lock = [
    'importers:', '', '  .:', '    dependencies:',
    "      '@seanhogg/builderforce-brain-embedded':", '        specifier: ^1.0.0', '        version: 1.2.3',
    "      '@seanhogg/builderforce-webcontainers':", '        specifier: ^2026.11.4', '        version: 2026.11.5(@typescript/typescript6@6.0.2)',
    "      '@seanhogg/builderforce-webcontainers-core':", '        specifier: ^2026.11.4', '        version: 2026.11.9',
  ].join('\n');
  // The dead `lockedVersion(lock, name = WEBCONTAINERS_PACKAGE, importer = '.')` pass-through was deleted; these four
  // assertions are the same cases through the one reader, lockedImporterVersion.
  assert.equal(lockedImporterVersion(lock, WEBCONTAINERS_PACKAGE), '2026.11.5'); // regression: single root pnpm workspace (2026-12-16)
  assert.equal(lockedImporterVersion(lock.replace(/\n/g, '\r\n'), WEBCONTAINERS_PACKAGE), '2026.11.5'); // regression: single root pnpm workspace (2026-12-16)
  assert.equal(lockedImporterVersion('importers: {}', WEBCONTAINERS_PACKAGE), null); // regression: single root pnpm workspace (2026-12-16)
  assert.equal(lockedImporterVersion(lock.replace('2026.11.5(', 'link:../x('), WEBCONTAINERS_PACKAGE), null); // regression: single root pnpm workspace (2026-12-16)
});

test('reads the real frontend lockfile', () => {
  // regression: single root pnpm workspace (2026-12-16) — the frontend is the `frontend` importer of the root lockfile.
  const version = lockedImporterVersion(readFileSync(join(root, 'pnpm-lock.yaml'), 'utf8'), WEBCONTAINERS_PACKAGE, 'frontend');
  assert.match(version ?? '', /^\d+\.\d+\.\d+/);
});

test('regression: single root pnpm workspace (2026-12-16) — reads the named importer, never another project\'s entry', () => {
  const lock = [
    'lockfileVersion: \'9.0\'', '', 'importers:', '', '  .: {}', '',
    '  api:', '    dependencies:',
    "      '@seanhogg/builderforce-webcontainers':", '        specifier: ^2026.11.1', '        version: 2026.11.1',
    '', '  clients/vscode:', '    devDependencies:',
    "      '@seanhogg/builderforce-webcontainers':", '        specifier: ^2026.11.4', '        version: 2026.11.7(@types/node@25.5.0)',
    '      wrangler:', '        specifier: ^4.70.0', '        version: 4.73.0(@cloudflare/workers-types@4.20260101.0)',
    '', '  frontend:', '    dependencies:',
    "      '@seanhogg/builderforce-webcontainers':", '        specifier: ^2026.11.4', '        version: 2026.11.5',
    '', 'packages:', '', "  '@seanhogg/builderforce-webcontainers@2026.11.9':", '    resolution: {integrity: sha512-x}',
  ].join('\n');
  // regression: single root pnpm workspace (2026-12-16) — lockedImporterVersion directly (no wrapper defaults).
  assert.equal(lockedImporterVersion(lock, WEBCONTAINERS_PACKAGE, 'frontend'), '2026.11.5');
  assert.equal(lockedImporterVersion(lock, WEBCONTAINERS_PACKAGE, 'clients/vscode'), '2026.11.7');
  assert.equal(lockedImporterVersion(lock, 'wrangler', 'clients/vscode'), '4.73.0');
  assert.equal(lockedImporterVersion(lock, 'wrangler', 'frontend'), null);
  assert.equal(lockedImporterVersion(lock, WEBCONTAINERS_PACKAGE, 'worker'), null);
  assert.equal(lockedImporterVersion(lock, WEBCONTAINERS_PACKAGE), null, 'the root importer declares nothing');
});

test('keys every file under webcontainers/dotnet/<version>/ and uploads the manifest last', () => {
  assert.equal(bundleObjectKey('2026.11.5', '_framework\\dotnet.js'), 'webcontainers/dotnet/2026.11.5/_framework/dotnet.js');
  assert.throws(() => bundleObjectKey('^2026.11.5', 'manifest.json'));
  assert.deepEqual(uploadOrder({ files: { 'refs/netcore.bin': 'x', '_framework/dotnet.js': 'y' } }), ['_framework/dotnet.js', 'refs/netcore.bin', 'manifest.json']);
  assert.equal(DOTNET_BUNDLE_CACHE_CONTROL, 'public, max-age=31536000, immutable');
});

test('accepts a bundle whose files match the manifest, and names every mismatch', () => {
  const good = bundle({ '_framework/dotnet.js': 'js', 'refs/netcore.bin': 'pack' });
  try {
    assert.deepEqual(bundleProblems(good.dir), []);
    writeFileSync(join(good.dir, 'refs/netcore.bin'), 'tampered');
    rmSync(join(good.dir, '_framework/dotnet.js'));
    assert.deepEqual(bundleProblems(good.dir), ['_framework/dotnet.js: missing', 'refs/netcore.bin: does not match its hash']);
  } finally {
    rmSync(good.dir, { recursive: true, force: true });
  }
  const old = bundle({ 'a.js': 'a' }, { format: 1, files: { 'a.js': sha('a'), '../escape': sha('a') } });
  try {
    assert.deepEqual(bundleProblems(old.dir), ['manifest format 1; the runtime reads 2', '../escape: not a plain relative path']);
  } finally {
    rmSync(old.dir, { recursive: true, force: true });
  }
});

test('the API route reads the same bucket prefix', () => {
  const route = readFileSync(join(root, 'api/src/presentation/middleware/dotnetBundleRoute.ts'), 'utf8');
  assert.ok(route.includes(`DOTNET_BUNDLE_R2_PREFIX = '${DOTNET_BUNDLE_R2_PREFIX}'`));
  assert.ok(route.includes(`DOTNET_BUNDLE_CACHE_CONTROL = '${DOTNET_BUNDLE_CACHE_CONTROL}'`));
});
