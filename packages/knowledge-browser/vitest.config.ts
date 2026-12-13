/**
 * The package's own test run (`npm test` here) — the same arrangement as the other hosted packages, for the same
 * Windows reason (a test file outside the runner's root fails to load from the frontend suite).
 *
 * The package is source-only and installs nothing: memory, react (through the view), vitest itself live in the
 * HOST's `frontend/node_modules`. The shared `hostedPackageConfig` (`scripts/sourcePackages.mjs`) re-resolves every
 * bare import made from inside a source-only package as if the frontend had made it, maps NodeNext `./x.js` imports
 * to `./x.ts`, and aliases the source-only packages from the ONE registry.
 *
 * The API suite also runs every source-only package's `*.test.ts` (api/vitest.config.ts),
 * where there is no React: so no test here imports the view's runtime (only its types),
 * and the labels mapper is tested where the catalogs live (frontend `labels.test.ts`,
 * Rovr's `KnowledgeView.test.tsx`).
 */
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { hostedPackageConfig } from '../../scripts/sourcePackages.mjs';

export default hostedPackageConfig(path.dirname(fileURLToPath(import.meta.url)), {
  environment: 'node',
  include: ['src/**/*.test.ts'],
  exclude: ['**/node_modules/**', 'dist/**'],
  testTimeout: 30_000,
});
