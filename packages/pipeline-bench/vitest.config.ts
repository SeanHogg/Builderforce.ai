/**
 * Unit-test config for the pipeline bench. Its modules are pure apart from the cassette store and the suite loader, which
 * read files through `node:fs`, so the tests need no environment and no setup file. The `@builderforce/*` imports are
 * source-only packages, resolved through the registry's aliases as every host's are. (The API's suite also collects these
 * tests: it runs every source-only package's `src/**\/*.test.ts`.)
 */

import path from "node:path";
import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";
import { sourcePackageAliases } from "../../scripts/sourcePackages.mjs";

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");

export default defineConfig({
  resolve: { alias: sourcePackageAliases(repoRoot) },
  test: {
    include: ["src/**/*.test.ts"],
    testTimeout: 10_000,
  },
});
