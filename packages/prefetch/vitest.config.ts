import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';
import { sourcePackageAliases } from '../../scripts/sourcePackages.mjs';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');

/** `@builderforce/code` is a source-only sibling with no install here: resolved through the registry's aliases, as in every host's test config. */
export default defineConfig({
  resolve: { alias: sourcePackageAliases(repoRoot) },
});
