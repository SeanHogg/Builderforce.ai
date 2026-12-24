/**
 * The package's own test run (`npm test` here). Source-only and installing nothing: react, testing-library, jsdom and
 * vitest live in the host's `frontend/node_modules`, resolved by `hostedPackageConfig` in `scripts/sourcePackages.mjs`.
 */
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { hostedPackageConfig } from '../../scripts/sourcePackages.mjs';

export default hostedPackageConfig(path.dirname(fileURLToPath(import.meta.url)), {
  environment: 'jsdom',
  include: ['src/**/*.test.{ts,tsx}'],
  exclude: ['**/node_modules/**', 'dist/**'],
  // The token regression scans all package and frontend sources on disk.
  testTimeout: process.platform === 'win32' ? 240_000 : 30_000,
  globals: true,
});
