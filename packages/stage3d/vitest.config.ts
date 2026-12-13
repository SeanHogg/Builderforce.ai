/**
 * The package's own test run (`npm test` here). Source-only and installing nothing: react, three, the r3f peers, testing-library,
 * jsdom and vitest live in the host's `frontend/node_modules`. The one-copy-of-each-peer resolver rule is the shared
 * `hostedPackageConfig` (`scripts/sourcePackages.mjs`), and the source-only packages resolve through the registry's aliases.
 */
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { hostedPackageConfig } from '../../scripts/sourcePackages.mjs';

export default hostedPackageConfig(path.dirname(fileURLToPath(import.meta.url)), {
  environment: 'jsdom',
  include: ['src/**/*.test.{ts,tsx}'],
  exclude: ['**/node_modules/**', 'dist/**'],
  globals: true,
});
