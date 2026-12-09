/**
 * Unit-test config for the composer command catalogue and its host-agnostic executors. Pure TypeScript, so no
 * environment or setup file. Its `@builderforce/*` imports (`app-detect`, `ide-templates/kits`, `code/measure`…) are
 * source-only packages, resolved through the registry's aliases as every host's are. The brain-embedded imports are
 * types only (erased), so no install of it is needed to run these.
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
