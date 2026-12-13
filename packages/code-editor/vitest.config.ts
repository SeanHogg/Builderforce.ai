/**
 * The package's own test run. It installs nothing: react, testing-library, jsdom and vitest are the frontend's
 * (the `test` script runs the frontend's vitest), resolved by the one-copy-of-each-peer rule in
 * `scripts/sourcePackages.mjs` (`hostedPackageConfig`, whose `peersFromHost` covers every source-only package's `src`).
 * No `vitest/config` import: that module only exists in the frontend's install.
 */
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { hostedPackageConfig } from '../../scripts/sourcePackages.mjs';

export default hostedPackageConfig(path.dirname(fileURLToPath(import.meta.url)), {
  include: ['src/**/*.test.{ts,tsx}'],
  environment: 'jsdom',
  testTimeout: 10_000,
});
