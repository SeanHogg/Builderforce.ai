/**
 * The package's own test run (`npm test` here). Source-only and installing nothing:
 * react, three, the r3f peers, testing-library, jsdom and vitest live in the host's
 * `frontend/node_modules`. The one-copy-of-each-peer resolver rule is the knowledge-graph
 * view's (`peersFromHost` — it already lists this package among the source roots it
 * re-resolves for), and the source-only packages resolve through the registry's aliases.
 */
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { sourcePackageAliases } from '../../scripts/sourcePackages.mjs';
import { peersFromHost } from '../knowledge-graph-view/vitest.config';

const HERE = path.dirname(fileURLToPath(import.meta.url)).replace(/^[a-z]:/, (drive) => drive.toUpperCase());
const FRONTEND = path.resolve(HERE, '../../frontend');

export default {
  root: HERE,
  plugins: [peersFromHost],
  resolve: { alias: sourcePackageAliases(path.resolve(HERE, '../..'), { installDir: FRONTEND }) },
  test: {
    environment: 'jsdom',
    include: ['src/**/*.test.{ts,tsx}'],
    exclude: ['**/node_modules/**', 'dist/**'],
    globals: true,
  },
};
