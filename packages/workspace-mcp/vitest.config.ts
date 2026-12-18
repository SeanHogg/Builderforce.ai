/**
 * Unit-test config. This package is source-only and imports its sibling source-only packages
 * (`@builderforce/agent-tools`, `@seanhogg/builderforce-mcp`, ...) by bare specifier, so tests resolve them through
 * the registry's aliases, as every host's do.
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
