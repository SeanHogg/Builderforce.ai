/**
 * Unit-test config for the Agent World. Its state is pure TypeScript; its view is DOM, so the view tests opt into jsdom
 * per file (`@vitest-environment jsdom`). The package is source-only and installs nothing in CI: vitest and jsdom come
 * from the frontend install (the `test` script runs the frontend's vitest), so it runs in the frontend's guards leg, not
 * the API suite, whose install has no jsdom. Its `@builderforce/*` imports are source-only packages, resolved through
 * the registry's aliases as every host's are, with their npm imports pinned to the frontend install.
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
      // The package installs nothing: the IndexedDB fake, like vitest and jsdom, is the frontend install's copy.
      { find: /^fake-indexeddb$/, replacement: path.join(repoRoot, "frontend/node_modules/fake-indexeddb/build/esm/index.js") },
    ],
  },
  test: {
    include: ["src/**/*.test.ts"],
    testTimeout: 10_000,
  },
};
