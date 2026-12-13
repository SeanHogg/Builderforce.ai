/**
 * The package's own test run. It installs nothing: react, testing-library, jsdom and vitest are the frontend's
 * (the `test` script runs the frontend's vitest), resolved by the same one-copy-of-each-peer rule the
 * knowledge-graph-view uses (`peersFromHost`, which lists this package's `src` among its source roots).
 * No `vitest/config` import: that module only exists in the frontend's install.
 */
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { sourcePackageAliases } from '../../scripts/sourcePackages.mjs';
import { peersFromHost } from '../knowledge-graph-view/vitest.config';

const HERE = path.dirname(fileURLToPath(import.meta.url)).replace(/^[a-z]:/, (drive) => drive.toUpperCase());
const REPO_ROOT = path.resolve(HERE, '../..');

export default {
  root: HERE,
  plugins: [peersFromHost],
  resolve: { alias: [...sourcePackageAliases(REPO_ROOT, { installDir: path.join(REPO_ROOT, 'frontend') })] },
  test: { include: ['src/**/*.test.{ts,tsx}'], environment: 'jsdom', testTimeout: 10_000 },
};
