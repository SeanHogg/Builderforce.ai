/**
 * Unit-test config for the shared Agent Skills package. Pure TypeScript (no `node:*`, no Worker/Env, no DOM), so its
 * tests need no environment, no setup file and no isolation — the same standalone gate the agent loop runs. Its one
 * sibling import (`@seanhogg/builderforce-code/walk`, the shared path normaliser) is source-only, so it resolves
 * through the registry's aliases, as every host's does.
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
