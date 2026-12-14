/**
 * The esbuild RESOLUTION every Node-side bundle of this package shares (the extension, its workers, the harness, the
 * extension-host integration suite, the trace recorder, the launcher plugin): the source-only package alias map, the
 * peer `nodePaths` fallback and the resolve plugins. Defined ONCE here and spread into each build's options, because a
 * per-branch copy in `esbuild.mjs` drifted: the `--integration` branch lacked it, so the suite's transitive imports of
 * `code-shield` / `provider-connect` source failed with "Could not resolve" in CI (Release job 151393901146).
 */
import * as fs from "node:fs";
import * as path from "node:path";
import { createRequire } from "node:module";
import { pinnedInstallResolve, sourcePackageAliasMap, sourcePackageRoots } from "../../../scripts/sourcePackages.mjs";

/** Rewrites a source-consumed shared package's NodeNext `./x.js` relative imports to the real `./x.ts` source (esbuild
 *  won't map .js→.ts on its own). The roots are read from the package manifests rather than hard-coded (which is how
 *  `run-context` would otherwise have failed to bundle the moment it imported its own `blocks.js`). Scoped to those
 *  roots by importer path so nothing else is affected.
 *  @param {string} repoRoot
 *  @returns {import('esbuild').Plugin} */
export function sharedPackageTsResolve(repoRoot) {
  const roots = sourcePackageRoots(repoRoot);
  return {
    name: "shared-package-ts-resolve",
    setup(build) {
      build.onResolve({ filter: /\.js$/ }, (args) => {
        if (!roots.some((root) => args.importer.startsWith(root))) return undefined;
        const tsPath = path.resolve(path.dirname(args.importer), args.path.replace(/\.js$/, ".ts"));
        return fs.existsSync(tsPath) ? { path: tsPath } : undefined;
      });
    },
  };
}

/**
 * `jsonc-parser` must bundle from its ESM build (`lib/esm/main.js`). With `platform: "node"` esbuild
 * reads `main` first, which is a UMD wrapper that does `require("./impl/format")` etc. at RUNTIME; esbuild
 * leaves those relative requires unbundled, so the bundle throws `Cannot find module './impl/format'` at
 * load and the extension fails to activate (2026.11.225). A narrow resolve plugin, rather than a global
 * `mainFields: ["module", "main"]`, so no other package's resolution changes. The package root is found from
 * the importer, so either `node_modules` copy works.
 * @type {import('esbuild').Plugin}
 */
export const jsoncParserEsmResolve = {
  name: "jsonc-parser-esm",
  setup(build) {
    build.onResolve({ filter: /^jsonc-parser$/ }, (args) => {
      const pkg = createRequire(path.join(args.resolveDir, "noop.js")).resolve("jsonc-parser/package.json");
      return { path: path.join(path.dirname(pkg), "lib", "esm", "main.js") };
    });
  },
};

/** Resolve the published memory MCP SDK's package-version lookup before its import.meta.url
 *  becomes out/extension.js. The relative lookup would otherwise leave the installed VSIX.
 *  @type {import('esbuild').Plugin} */
export const memoryMcpPackageVersion = {
  name: "memory-mcp-package-version",
  setup(build) {
    build.onLoad({ filter: /[\\/]transports[\\/](sdk|version)\.js$/ }, (args) => {
      const normalized = args.path.replaceAll("\\", "/");
      if (!/\/@seanhogg\/builderforce-memory-mcp\/dist\/transports\/(sdk|version)\.js$/.test(normalized)) return;
      const source = fs.readFileSync(args.path, "utf8");
      if (!source.includes("../../package.json")) return;
      const packageFile = path.resolve(path.dirname(args.path), "../../package.json");
      const { name, version } = JSON.parse(fs.readFileSync(packageFile, "utf8"));
      if (name !== "@seanhogg/builderforce-memory-mcp" || typeof version !== "string" || !version) {
        throw new Error(`[esbuild] Missing memory MCP version in ${packageFile}`);
      }
      const contents = source.replace(/\brequire\(["']\.\.\/\.\.\/package\.json["']\)\.version\b/g, JSON.stringify(version));
      if (contents.includes("../../package.json")) {
        throw new Error(`[esbuild] Unrecognized memory MCP package lookup in ${args.path}`);
      }
      return { contents, loader: "js", resolveDir: path.dirname(args.path) };
    });
  },
};

/** The plugins the trace recorder (and the in-memory tree-sitter manifest build) take from the full set. */
export const TRACE_RECORDER_PLUGINS = ["shared-package-ts-resolve", "pinned-install-resolve", "memory-mcp-package-version"];
/** The plugins the browser launcher `agents` plugin takes from the full set. */
export const LAUNCHER_PLUGINS = ["shared-package-ts-resolve", "pinned-install-resolve"];

/**
 * The resolution options to spread into an esbuild build: `{ alias, nodePaths, plugins }`.
 *
 * - `alias`: every source-only package export (`sourcePackageAliasMap`), subpaths included.
 * - `nodePaths`: this package's `node_modules`, the fallback for source-only packages' PEER imports (after node's own walk).
 * - `plugins`: the full set, in order — ts resolve, the memory/pinned install pin, jsonc ESM, memory MCP version.
 *
 * @param {{ here: string, repoRoot: string, only?: readonly string[] }} args `only` narrows `plugins` to those plugin
 *   names (keeping their order): the trace recorder and the launcher take a subset (`TRACE_RECORDER_PLUGINS`, `LAUNCHER_PLUGINS`).
 * @returns {{ alias: Record<string, string>, nodePaths: string[], plugins: import('esbuild').Plugin[] }}
 */
export function nodeBundleResolution({ here, repoRoot, only }) {
  const plugins = [sharedPackageTsResolve(repoRoot), pinnedInstallResolve(here), jsoncParserEsmResolve, memoryMcpPackageVersion];
  return {
    alias: sourcePackageAliasMap(repoRoot),
    nodePaths: [path.join(here, "node_modules")],
    plugins: only ? plugins.filter((p) => only.includes(p.name)) : plugins,
  };
}
