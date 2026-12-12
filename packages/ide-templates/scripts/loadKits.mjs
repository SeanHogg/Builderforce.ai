/**
 * Loads this package's TypeScript source from a plain `.mjs` script, with no new dependency.
 *
 * It uses the same machinery the package's own tests run on: vitest's bundled Vite server
 * (`createViteServer`, re-exported by `vitest/node`) with `sourcePackageAliases` — so the
 * kits' extensionless imports and `@builderforce/*` source-only packages resolve exactly as
 * they do in `vitest.config.ts`.
 */
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createViteServer } from 'vitest/node';
import { sourcePackageAliases } from '../../../scripts/sourcePackages.mjs';

const packageDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const repoRoot = path.resolve(packageDir, '..', '..');

/** Runs `use` with the loader `(srcRelativePath) => module`, then closes the server. */
export async function withKitModules(use) {
  const server = await createViteServer({
    root: packageDir,
    configFile: false,
    logLevel: 'error',
    appType: 'custom',
    resolve: { alias: sourcePackageAliases(repoRoot, { installDir: packageDir }) },
    server: { middlewareMode: true, hmr: false, watch: null },
    optimizeDeps: { noDiscovery: true, include: [] },
  });
  try {
    return await use((srcPath) => server.ssrLoadModule(`/${srcPath}`));
  } finally {
    await server.close();
  }
}
