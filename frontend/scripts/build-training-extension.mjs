import { build } from 'esbuild';
import { fileURLToPath } from 'node:url';
import { pinnedInstallResolve, sourcePackageAliasMap } from '../../scripts/sourcePackages.mjs';
import { bundleNotices } from '../../scripts/lib/bundleNotices.mjs';

const absWorkingDir = fileURLToPath(new URL('../', import.meta.url));
const extension = fileURLToPath(new URL('../public/runtime-assets/torch-extension.js', import.meta.url));
const notices = bundleNotices({ product: 'torch-extension.js', workingDir: absWorkingDir });

await build({
  absWorkingDir,
  nodePaths: [fileURLToPath(new URL('../node_modules/', import.meta.url))],
  entryPoints: ['src/lib/training/torchPythonExtension.ts'],
  outfile: extension,
  bundle: true,
  format: 'esm',
  platform: 'browser',
  minify: true,
  plugins: [notices.plugin],
});
// The preview serves only the module, so the notices travel with it.
notices.write(extension, { inlineJavaScript: true });

// Keep both the WebContainer runtime and the CPU trainer off the page and
// server graphs. One self-contained worker asset carries the trusted program.
const workerNotices = bundleNotices({ product: 'model-training.js', workingDir: absWorkingDir });
const shared = {
  absWorkingDir,
  nodePaths: [fileURLToPath(new URL('../node_modules/', import.meta.url))],
  bundle: true,
  platform: 'browser',
  minify: true,
  plugins: [workerNotices.plugin, pinnedInstallResolve(absWorkingDir)],
};
await build({
  ...shared,
  entryPoints: ['scripts/containerProcess.ts'],
  outfile: 'public/workers/model-training.js',
  format: 'iife',
  tsconfigRaw: {},
  alias: sourcePackageAliasMap(fileURLToPath(new URL('../../', import.meta.url))),
});
workerNotices.write(fileURLToPath(new URL('../public/workers/model-training.NOTICES.txt', import.meta.url)));
