/**
 * Unit-test config for the Agent World. Its state is pure TypeScript; its view is DOM, so the view tests opt into jsdom
 * per file (`@vitest-environment jsdom`). Its `@builderforce/*` imports are source-only packages, resolved
 * through the registry's aliases as every host's are.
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
