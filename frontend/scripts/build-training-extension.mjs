import { build } from 'esbuild';
import { fileURLToPath } from 'node:url';

await build({
  absWorkingDir: fileURLToPath(new URL('../', import.meta.url)),
  nodePaths: [fileURLToPath(new URL('../node_modules/', import.meta.url))],
  entryPoints: ['src/lib/training/torchPythonExtension.ts'],
  outfile: 'public/runtime-assets/torch-extension.js',
  bundle: true,
  format: 'esm',
  platform: 'browser',
  minify: true,
});
