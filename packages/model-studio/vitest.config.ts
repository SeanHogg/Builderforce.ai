/**
 * The package's own test run (`npm test` here), the same arrangement as the other hosted packages.
 *
 * Source-only and installs nothing: react, testing-library, jsdom, the memory engine and vitest
 * itself live in the HOST's `frontend/node_modules`. `hostedPackageConfig` (`scripts/sourcePackages.mjs`)
 * re-resolves every bare import made from inside a source-only package as if the frontend had made it
 * and aliases the source-only packages (model-artifact, webdit/torch, …) from the ONE registry.
 *
 * The API suite does not run these (`api/vitest.config.ts` TESTED_BY_THEIR_HOST): the panels render
 * React and the engine tests need the frontend's engine install.
 */
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { hostedPackageConfig } from '../../scripts/sourcePackages.mjs';

export default hostedPackageConfig(path.dirname(fileURLToPath(import.meta.url)), {
  environment: 'jsdom',
  setupFiles: ['./src/testing/cleanup.test-util.ts'],
  include: ['src/**/*.test.{ts,tsx}'],
  exclude: ['**/node_modules/**', 'dist/**'],
  testTimeout: 60_000,
});
