/**
 * Unit-test config for agent workforces. The package is pure TypeScript (no `node:*`, no DOM in its sources), so its
 * tests need no environment, no setup file and no isolation. It is source-only and installs nothing: vitest and the
 * IndexedDB fake come from the frontend install (the `test` script runs the frontend's vitest). Its `@builderforce/*`
 * imports are source-only packages, resolved through the registry's aliases as every host's are, with their npm imports
 * pinned to the frontend install.
 *
 * No `vitest/config` import: that module only exists in the frontend's install.
 */

import path from "node:path";
import { fileURLToPath } from "node:url";
import { sourcePackageAliases } from "../../scripts/sourcePackages.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(here, "../..");

export default {
  root: here,
  resolve: {
    alias: [
      ...sourcePackageAliases(repoRoot, { installDir: path.join(repoRoot, "frontend") }),
      { find: /^fake-indexeddb$/, replacement: path.join(repoRoot, "frontend/node_modules/fake-indexeddb/build/esm/index.js") },
    ],
  },
  test: {
    include: ["src/**/*.test.ts"],
    testTimeout: 10_000,
  },
};
