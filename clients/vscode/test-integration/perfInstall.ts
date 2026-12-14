import * as fs from 'node:fs/promises';
import * as path from 'node:path';
import { constants } from 'node:fs';

export const PERF_ENTRY = 'bf-perf-entry.cjs';

/** Copy the installed VSIX into an isolated extension directory. Only its manifest's main
 * pointer changes. The probe still requires the original build and passes VS Code's actual
 * ExtensionContext. For a development run omit checkout-only directories from the copy. */
export async function preparePerfInstall(root: string, source: string, probe: string, dev: boolean) {
  const extensions = path.join(root, 'extensions');
  const driver = path.join(root, 'driver');
  const manifest = JSON.parse(await fs.readFile(path.join(source, 'package.json'), 'utf8')) as {
    name: string; publisher: string; version: string; main: string; engines: { vscode: string };
  };
  const folder = path.join(extensions, `${manifest.publisher}.${manifest.name}-${manifest.version}`);
  const devOnly = new Set(['node_modules', '.vscode-test', '.git', '.builderforce', 'src', 'test-integration', 'webview', 'out-integration']);
  await fs.mkdir(extensions, { recursive: true });
  await fs.cp(source, folder, {
    recursive: true, verbatimSymlinks: true, mode: constants.COPYFILE_FICLONE,
    filter: file => !dev || (!devOnly.has(path.relative(source, file).split(path.sep)[0]!) && !file.endsWith('.vsix')),
  });
  const entry = JSON.stringify('./' + manifest.main.replace(/^\.\//, ''));
  await fs.writeFile(path.join(folder, PERF_ENTRY),
    `module.exports = require(${JSON.stringify(probe)}).instrumentActivation(() => require(${entry}));\n`);
  await fs.writeFile(path.join(folder, 'package.json'), JSON.stringify({ ...manifest, main: './' + PERF_ENTRY }));
  await fs.mkdir(driver);
  await fs.writeFile(path.join(driver, 'package.json'), JSON.stringify({
    name: 'perf-driver', publisher: 'builderforce-test', version: '1.0.0', engines: manifest.engines,
    main: './driver.cjs', activationEvents: [],
  }));
  await fs.writeFile(path.join(driver, 'driver.cjs'), 'module.exports = {};\n');
  return { folder, extensions, driver };
}

