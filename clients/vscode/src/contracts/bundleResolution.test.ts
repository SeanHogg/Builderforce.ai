import { readFileSync } from "node:fs";
import * as path from "node:path";
import { fileURLToPath } from "node:url";
import * as esbuild from "esbuild";
import { describe, expect, it } from "vitest";
import { LAUNCHER_PLUGINS, TRACE_RECORDER_PLUGINS, nodeBundleResolution } from "../../scripts/bundleResolution.mjs";
import { readSourcePackages } from "../../../../scripts/sourcePackages.mjs";

const here = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const repoRoot = path.resolve(here, "../..");
const names = (plugins: { name: string }[]) => plugins.map((p) => p.name);

describe("nodeBundleResolution", () => {
  it("aliases every source-only package specifier, falls back to this package's node_modules and carries the full plugin set in order", () => {
    const resolution = nodeBundleResolution({ here, repoRoot });
    for (const { specifier } of readSourcePackages(repoRoot)) expect(resolution.alias).toHaveProperty([specifier]);
    expect(resolution.nodePaths).toEqual([path.join(here, "node_modules")]);
    expect(names(resolution.plugins)).toEqual(["shared-package-ts-resolve", "pinned-install-resolve", "jsonc-parser-esm", "memory-mcp-package-version"]);
  });

  it("the trace recorder and the launcher take their plugin subsets from the same set, with the same alias and nodePaths", () => {
    const full = nodeBundleResolution({ here, repoRoot });
    const trace = nodeBundleResolution({ here, repoRoot, only: TRACE_RECORDER_PLUGINS });
    const launcher = nodeBundleResolution({ here, repoRoot, only: LAUNCHER_PLUGINS });
    expect(names(trace.plugins)).toEqual(["shared-package-ts-resolve", "pinned-install-resolve", "memory-mcp-package-version"]);
    expect(names(launcher.plugins)).toEqual(["shared-package-ts-resolve", "pinned-install-resolve"]);
    expect(trace.alias).toEqual(full.alias);
    expect(launcher.nodePaths).toEqual(full.nodePaths);
  });
});

describe("the --integration bundle's resolution", () => {
  it("regression: the --integration bundle resolves code-shield and provider-connect's source-only imports (Release job 151393901146)", async () => {
    const resolution = nodeBundleResolution({ here, repoRoot });
    for (const specifier of ["@builderforce/secret-redaction", "@builderforce/sarif", "@seanhogg/builderforce-local-inference", "@builderforce/model-catalog"]) {
      expect(resolution.alias).toHaveProperty([specifier]);
    }
    const result = await esbuild.build({
      stdin: { contents: 'import "@builderforce/code-shield"; import "@builderforce/provider-connect";', resolveDir: here, loader: "ts" },
      bundle: true,
      write: false,
      platform: "node",
      format: "cjs",
      target: "node20",
      logLevel: "silent",
      // Same externals as the --integration build; code-shield and provider-connect import no native addon.
      external: ["vscode", "oxc-parser"],
      ...resolution,
    });
    expect(result.errors).toEqual([]);
  }, 60_000);

  it("regression: the integration, harness and extension builds all spread the one shared resolution, and esbuild.mjs defines none inline", () => {
    const source = readFileSync(path.join(here, "esbuild.mjs"), "utf8");
    const between = (from: string, to: string) => source.slice(source.indexOf(from), source.indexOf(to));
    const integration = between("const options = integration", ": harness");
    const harness = between("  : harness\n", "  : {\n      entryPoints: [\"src/extension.ts\"]");
    const extension = between("entryPoints: [\"src/extension.ts\"]", "/**\n * The extension host's `bfi` worker");
    for (const branch of [integration, harness, extension]) {
      expect(branch).toContain("...resolution,");
      expect(branch).not.toMatch(/alias:\s|nodePaths:|plugins:/);
    }
    expect(source).not.toContain("alias: sharedPackageAliases");
    expect(source).not.toContain('name: "shared-package-ts-resolve"');
    expect(source).not.toContain("peerNodePaths");
  });
});
