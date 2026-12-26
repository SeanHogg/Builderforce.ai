import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';
import { sourcePackageAliases } from '../../scripts/sourcePackages.mjs';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');

/** `@builderforce/code/hash` is imported by source, so tests resolve it through the registry's aliases like every host. */
export default defineConfig({
  resolve: { alias: sourcePackageAliases(repoRoot) },
});
