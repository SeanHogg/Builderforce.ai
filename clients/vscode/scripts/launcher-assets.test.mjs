import assert from 'node:assert/strict';
import { mkdtemp, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { createLocalLauncher } from '@seanhogg/builderforce-webcontainers/launcher/server';
import { writeIdeLauncherAssets } from './launcher-assets.mjs';

test('the packaged IDE launcher serves every split runtime module without node_modules', async (t) => {
  const root = await mkdtemp(join(tmpdir(), 'bf-ide-launcher-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const distDir = join(root, 'bfwc');
  const source = await writeIdeLauncherAssets(distDir);
  const chunks = await readdir(join(source, 'launcher', 'chunks'));
  assert.ok(chunks.length > 0);
  const launcher = await createLocalLauncher({
    projectDir: root, distDir, tls: false, manifestText: '{"name":"test","version":1}',
  });
  try {
    await Promise.all(chunks.map(async (name) => {
      const response = await fetch(new URL('/launcher/chunks/' + name, launcher.url));
      assert.equal(response.status, 200, name);
      assert.match(response.headers.get('content-type'), /javascript/);
      assert.ok((await response.arrayBuffer()).byteLength > 0);
    }));
  } finally {
    await launcher.close();
  }
});
