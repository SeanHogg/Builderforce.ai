import { build } from 'esbuild';
import { fileURLToPath } from 'node:url';
import { bundleNotices } from '../../scripts/lib/bundleNotices.mjs';

const absWorkingDir = fileURLToPath(new URL('../', import.meta.url));
const notices = bundleNotices({ product: 'torch-extension.js', workingDir: absWorkingDir });

await build({
  absWorkingDir,
  nodePaths: [fileURLToPath(new URL('../node_modules/', import.meta.url))],
  entryPoints: ['src/lib/training/torchPythonExtension.ts'],
  outfile: 'public/runtime-assets/torch-extension.js',
  bundle: true,
  format: 'esm',
  platform: 'browser',
  minify: true,
  plugins: [notices.plugin],
});
// The preview serves this one file on its own, without a notices file.
notices.expectNone();
