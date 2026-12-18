/**
 * Unit-test config for the relay / policy / naming modules. The packaging test (`test/package.test.mjs`) runs
 * against the built `dist` under `node --test`; these tests import the SOURCE, so the source-only sibling packages
 * (`@builderforce/secret-redaction`, `@builderforce/tool-output-policy`) resolve through the registry's aliases,
 * as every other host's do.
 */
import path from "node:path";
import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";
import { sourcePackageAliases } from "../../scripts/sourcePackages.mjs";

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");

export default defineConfig({
  resolve: { alias: sourcePackageAliases(repoRoot) },
  test: {
    include: ["test/**/*.test.ts"],
    testTimeout: 10_000,
  },
});
