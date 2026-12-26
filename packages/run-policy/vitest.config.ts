import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';
import { sourcePackageAliases } from '../../scripts/sourcePackages.mjs';

// CI runs this package independently, without a host app's workspace resolver.
const repoRoot = fileURLToPath(new URL('../../', import.meta.url));

export default defineConfig({
  resolve: { alias: sourcePackageAliases(repoRoot) },
});
