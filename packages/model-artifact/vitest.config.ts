import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';
import { sourcePackageAliases } from '../../scripts/sourcePackages.mjs';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');

/**
 * This package imports the repo's one FNV-1a by source (`@builderforce/code/hash`), and a
 * source-only package has no install of its own — so its tests resolve it through the
 * registry's aliases, exactly as every host's test config does.
 */
export default defineConfig({
  resolve: { alias: sourcePackageAliases(repoRoot) },
});
