/**
 * `linkedTargets` (`linkedPackages.mjs`): the local packages a manifest depends on, by `workspace:` name or by path.
 * Plain node:test; run by api's `npm run check` (api/scripts/checks.manifest.mjs).
 */
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { after, test } from 'node:test';
import { linkedTargets, readManifest } from './linkedPackages.mjs';

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), '..');
const root = mkdtempSync(join(tmpdir(), 'linked-packages-'));
after(() => rmSync(root, { recursive: true, force: true }));

function put(path, content) {
  mkdirSync(dirname(join(root, path)), { recursive: true });
  writeFileSync(join(root, path), typeof content === 'string' ? content : JSON.stringify(content));
}

put('pnpm-workspace.yaml', "packages:\n  - 'packages/*'\n  - app\n");
put('packages/core/package.json', { name: '@x/core' });
put('packages/ui/package.json', { name: '@x/ui' });
put('shim/package.json', { name: 'shim' });
put('app/package.json', {
  name: 'app',
  dependencies: { '@x/core': 'workspace:*', react: '^19.0.0' },
  devDependencies: { '@x/ui': 'workspace:^', shim: 'file:../shim', ghost: 'workspace:*', gone: 'link:../nowhere' },
});

test('regression: workspace: dependencies resolve to their project directory by name', () => {
  const app = join(root, 'app');
  assert.deepEqual(linkedTargets(app, readManifest(app)).sort(), [
    join(root, 'packages', 'core'), join(root, 'packages', 'ui'), join(root, 'shim'),
  ].sort());
});

test('a manifest with no local dependency links nothing', () => {
  assert.deepEqual(linkedTargets(join(root, 'packages', 'core'), { dependencies: { react: '^19.0.0' } }), []);
});

test('regression: the real frontend still reaches the Brain packages it consumes', () => {
  const frontend = join(repoRoot, 'frontend');
  const targets = linkedTargets(frontend, readManifest(frontend)).map((dir) => dir.split(/[\\/]/).slice(-2).join('/'));
  for (const dir of ['packages/brain-embedded', 'packages/brain-ui', 'packages/studio']) assert.ok(targets.includes(dir), dir);
});
