import * as fs from 'node:fs/promises';
import { tmpdir } from 'node:os';
import * as path from 'node:path';
import { createRequire } from 'node:module';
import { expect, it } from 'vitest';
import { PERF_ENTRY, preparePerfInstall } from '../../test-integration/perfInstall';

it('regression: the perf installation can measure natural startup using the exact packaged entry and an independent driver', async () => {
  const root = await fs.mkdtemp(path.join(tmpdir(), 'bf-probe-install-'));
  try {
    const product = path.join(root, 'original');
    await fs.mkdir(product);
    const manifest = { name: 'product', publisher: 'example', version: '1.2.3', engines: { vscode: '^1.101.0' },
      activationEvents: ['onStartupFinished'], main: './host.cjs' };
    const code = 'exports.activate = context => context;';
    await fs.writeFile(path.join(product, 'package.json'), JSON.stringify(manifest));
    await fs.writeFile(path.join(product, 'host.cjs'), code);
    const probe = path.join(root, 'probe.cjs');
    await fs.writeFile(probe, 'exports.instrumentActivation = load => ({ activate: ctx => load().activate(ctx) });');
    const install = await preparePerfInstall(root, product, probe, false);
    const readManifest = async (directory: string) => JSON.parse(await fs.readFile(path.join(directory, 'package.json'), 'utf8'));
    expect(await readManifest(product)).toEqual(manifest);
    expect(await readManifest(install.folder)).toEqual({ ...manifest, main: './' + PERF_ENTRY });
    const driver = await readManifest(install.driver);
    expect(driver.activationEvents).toEqual([]);
    expect(driver.extensionDependencies).toBeUndefined();
    expect(await fs.readFile(path.join(install.folder, 'host.cjs'), 'utf8')).toBe(code);
    const actual = createRequire(path.join(install.folder, 'package.json'))('./' + PERF_ENTRY);
    const context = { extensionPath: install.folder };
    expect(actual.activate(context)).toBe(context);
  } finally {
    await fs.rm(root, { recursive: true, force: true });
  }
});
