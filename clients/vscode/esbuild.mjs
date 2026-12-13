/**
 * Bundles the extension into a single CommonJS file so ESM-only dependencies
 * (e.g. @seanhogg/builderforce-memory — Evermind Write-Through Cognition) can be
 * imported normally. `vscode` is provided by the host, so it stays external.
 */
import * as esbuild from "esbuild";
import { createHash } from "node:crypto";
import * as fs from "node:fs";
import { spawnSync } from "node:child_process";
import * as path from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";
import { computeBuildId } from "./buildId.mjs";
import { writeIdeLauncherAssets } from "./scripts/launcher-assets.mjs";
import { manifestEditorSchema } from "./scripts/manifest-editor-schema.mjs";
import { analyzerBindingSpecs, bindingMismatches } from "./scripts/analyzer-bindings.mjs";
import { pinnedInstallResolve, sourcePackageAliasMap, sourcePackageRoots } from "../../scripts/sourcePackages.mjs";
import { copyBfiAddons } from "../../scripts/lib/copyBfiAddons.mjs";

const watch = process.argv.includes("--watch");
const production = process.argv.includes("--production");
// The headless harness: the scenario replayer + the live probe, bundled as a Node CLI
// so the extension's chat can be exercised without packaging or installing a VSIX.
// Built to a SEPARATE entry point (never shipped in the .vsix — see .vscodeignore).
const harness = process.argv.includes("--harness");
// The extension-host integration suite: the Mocha entry VS Code loads inside the
// running host, plus the launcher that downloads/boots that host. Bundled (not tsc'd)
// so it resolves dependencies exactly as the shipped extension does, and written to a
// SEPARATE directory that is never packaged (see .vscodeignore).
const integration = process.argv.includes("--integration");
// `--trace-recorder <outdir>`: build ONLY the trace recorder's four ESM entries into <outdir> (the end-to-end
// test uses this); nothing else in out/ is touched or cleaned.
const traceOnlyAt = process.argv.indexOf("--trace-recorder");
const traceOnlyDir = traceOnlyAt >= 0 ? path.resolve(process.argv[traceOnlyAt + 1] ?? "out") : undefined;

// Clean stale per-file output from the old tsc build so out/ holds only the bundle.
// Skipped for the harness build, which must not wipe an existing extension bundle.
// `out/analyzers` survives: it is an npm install guarded by its own stamp
// (`installBundledAnalyzers`), and wiping it made every build reinstall it from npm.
if (!harness && !integration && traceOnlyDir === undefined && fs.existsSync("out")) {
  for (const entry of fs.readdirSync("out")) {
    if (entry !== "analyzers") fs.rmSync(path.join("out", entry), { recursive: true, force: true });
  }
}

const here = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(here, "../..");

// The shared contracts (`@builderforce/agent-tools`, `run-context`, the canvas
// contract) are consumed as SOURCE (no dist — mirrors how `api` resolves them via
// tsconfig paths), so the editor surface runs the SAME tool definitions as the cloud.
// Both the alias map and the roots below are derived from the package manifests, so a
// new shared package is bundled here, in the harness and on the web without a list to
// remember. See `scripts/sourcePackages.mjs`.
//
// `@builderforce/agent-tools/node-path` is agent-tools' node-only export condition (the
// shared workspace-containment path resolver). The package ROOT stays node-builtin-free
// because the Cloudflare Worker imports it; this subpath is Node-surface-only, which is
// why it is a separate entry rather than a re-export from the index — esbuild matches
// the longest alias key, so both resolve correctly.
const sharedPackageAliases = sourcePackageAliasMap(repoRoot);

/** Source-only packages with PEERS and no install of their own (`@builderforce/knowledge-client`:
 *  `@seanhogg/builderforce-memory`) resolve those bare imports from THIS package's install,
 *  as `tsconfig.json` maps them for tsc — a fallback only, after node's own walk (the same
 *  shape as `clients/chrome/build.mjs`). */
const peerNodePaths = [path.join(here, "node_modules")];

/** ONE memory engine in every bundle: `@seanhogg/builderforce-memory` (+ subpaths) and
 *  `-memory-engine` always resolve from THIS package's install, whoever imports them — a
 *  source-only package's own `node_modules` copy is never bundled beside it. */
const pinnedMemoryResolve = pinnedInstallResolve(here);

/** Source-consumed shared packages whose NodeNext `./x.js` imports must be rewritten to
 *  `./x.ts`. The resolver plugin below reads these roots rather than hard-coding one
 *  (which is how `run-context` would otherwise have failed to bundle the moment it
 *  imported its own `blocks.js`). */
const tsSourcePackageRoots = sourcePackageRoots(repoRoot);

/** …and rewrite its NodeNext `./x.js` relative imports to the real `./x.ts` source
 *  (esbuild won't map .js→.ts on its own). Scoped to that package so nothing else
 *  is affected. */
const agentToolsTsResolve = {
  name: "shared-package-ts-resolve",
  setup(build) {
    build.onResolve({ filter: /\.js$/ }, (args) => {
      if (!tsSourcePackageRoots.some((root) => args.importer.startsWith(root))) return undefined;
      const tsPath = path.resolve(path.dirname(args.importer), args.path.replace(/\.js$/, ".ts"));
      return fs.existsSync(tsPath) ? { path: tsPath } : undefined;
    });
  },
};

/**
 * `jsonc-parser` must bundle from its ESM build (`lib/esm/main.js`). With `platform: "node"` esbuild
 * reads `main` first, which is a UMD wrapper that does `require("./impl/format")` etc. at RUNTIME; esbuild
 * leaves those relative requires unbundled, so the bundle throws `Cannot find module './impl/format'` at
 * load and the extension fails to activate (2026.11.225). A narrow resolve plugin, rather than a global
 * `mainFields: ["module", "main"]`, so no other package's resolution changes. The package root is found from
 * the importer, so either `node_modules` copy works.
 */
const jsoncParserEsmResolve = {
  name: "jsonc-parser-esm",
  setup(build) {
    build.onResolve({ filter: /^jsonc-parser$/ }, (args) => {
      const pkg = createRequire(path.join(args.resolveDir, "noop.js")).resolve("jsonc-parser/package.json");
      return { path: path.join(path.dirname(pkg), "lib", "esm", "main.js") };
    });
  },
};

// Resolve the published memory MCP SDK's package-version lookup before its import.meta.url
// becomes out/extension.js. The relative lookup would otherwise leave the installed VSIX.
const memoryMcpPackageVersion = {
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

/**
 * Post-build guard: a bundle containing an unbundled UMD factory (`define(["require","exports","./x"]`
 * or `require("./impl/…")`) loads fine in the build but throws `Cannot find module` in the host.
 * The same applies to metadata lookups that leave the package from the out/ directory.
 */
function assertBundledRuntimePaths(files) {
  const patterns = [/define\(\["require",\s*"exports",\s*"\.\//, /require\("\.\/impl\//];
  for (const file of files) {
    if (!fs.existsSync(file)) continue;
    const text = fs.readFileSync(file, "utf8");
    if (/["']\.\.\/\.\.\/package\.json["']/.test(text)) {
      throw new Error(`[esbuild] ${file} contains a runtime package-version lookup outside the bundle`);
    }
    const hit = patterns.find((p) => p.test(text));
    if (hit) throw new Error(`[esbuild] ${file} contains an unbundled UMD module (${hit}) that requires relative files at runtime and would throw "Cannot find module" on load. A dependency resolved its UMD \`main\` build: alias it to its ESM build (see jsoncParserEsmResolve).`);
  }
}

/**
 * A REAL `import.meta.url` inside the CommonJS bundle.
 *
 * esbuild has to shim `import.meta` when it emits CJS, and its shim is an empty object
 * — so every bundled ESM dependency that does `createRequire(import.meta.url)` (the
 * Agent/MCP SDKs do, at MODULE scope) receives `undefined` and throws
 * `The argument 'filename' must be a file URL object, file URL string, or absolute path
 * string` before a single line of our code runs. That is not a degraded feature: the
 * extension fails to ACTIVATE, so every command, view and webview is dead, and the only
 * evidence is one notification in a window the user may already have dismissed.
 *
 * It shipped that way in 2026.7.126 → 2026.8.128 and no offline test could see it,
 * because the bundle is only ever LOADED by a real extension host — which is exactly the
 * gap `test-integration/` now covers.
 *
 * `pathToFileURL(__filename).href` is the honest value: a file URL, so both
 * `createRequire(...)` and `fileURLToPath(...)` consumers get what they expect (a bare
 * `__filename` would satisfy the first and break the second).
 */
const buildIdentity = {
  define: {
    __BF_BUILD_ID__: JSON.stringify(computeBuildId(here)),
    __BF_BUILT_AT__: JSON.stringify(new Date().toISOString()),
  },
};

const importMetaUrlShim = {
  banner: { js: `var __bfImportMetaUrl = require("node:url").pathToFileURL(__filename).href;` },
  define: { "import.meta.url": "__bfImportMetaUrl" },
};

/** @type {import('esbuild').BuildOptions} */
const options = integration
  ? {
      // `suite.cjs` runs INSIDE the extension host (so `vscode` is provided);
      // `runTests.cjs` runs outside it, in plain Node.
      entryPoints: { suite: "test-integration/index.ts", runTests: "test-integration/runTests.ts" },
      bundle: true,
      outdir: "out-integration",
      outExtension: { ".js": ".cjs" },
      platform: "node",
      format: "cjs",
      target: "node20",
      // `vscode` is the host's. Mocha and the launcher stay external and resolve from
      // this package's `node_modules` at runtime: bundling Mocha inlines its
      // `require.resolve` worker paths, which only resolve as real files on disk.
      external: ["vscode", "mocha", "@vscode/test-electron", "oxc-parser"],
      // The suite imports source that does `createRequire(import.meta.url)` (`node-local-sqlite`): without the shim
      // it throws inside the CJS bundle and `node:sqlite` is reported "not available" in a host that has it.
      ...importMetaUrlShim,
      sourcemap: true,
      logLevel: "warning",
    }
  : harness
  ? {
      entryPoints: ["harness/cli.ts"],
      bundle: true,
      outfile: "out/harness.cjs",
      platform: "node",
      format: "cjs",
      target: "node20",
      // The harness never runs inside the editor, so `vscode` must not even be
      // reachable — anything that reaches for it belongs on the extension side.
      external: ["vscode", "react", "react-dom", "oxc-parser"],
      alias: sharedPackageAliases,
      nodePaths: peerNodePaths,
      plugins: [agentToolsTsResolve, pinnedMemoryResolve, jsoncParserEsmResolve, memoryMcpPackageVersion],
      ...importMetaUrlShim,
      define: { ...importMetaUrlShim.define, ...buildIdentity.define },
      sourcemap: true,
      logLevel: "warning",
    }
  : {
      entryPoints: ["src/extension.ts"],
      bundle: true,
      outfile: "out/extension.js",
      platform: "node",
      format: "cjs",
      target: "node20",
      // `oxc-parser` is a native addon (the duplicates parse port, `runDelta/analyzers/oxcParse.ts`): it is required at runtime
      // from `out/analyzers/node_modules`, and every worker bundle below inherits this list (`...options`).
      external: ["vscode", "oxc-parser"],
      alias: sharedPackageAliases,
      nodePaths: peerNodePaths,
      plugins: [agentToolsTsResolve, pinnedMemoryResolve, jsoncParserEsmResolve, memoryMcpPackageVersion],
      ...importMetaUrlShim,
      define: { ...importMetaUrlShim.define, ...buildIdentity.define },
      sourcemap: !production,
      minify: production,
      logLevel: "info",
    };

/**
 * The extension host's `bfi` worker (`src/hostBfi/worker.ts`, PRD 34 §3.1): a SECOND
 * entry beside `extension.js`, started by `worker_threads`, plus the vendored wasm it
 * loads by path (`out/bfi_web_bg.wasm`; `out/` ships in the .vsix). Same options as the
 * extension bundle — it is Node, CJS, and needs the same `import.meta.url` shim.
 */
const hostWorker = harness || integration ? null : { ...options, entryPoints: ["src/hostBfi/worker.ts"], outfile: "out/bfiHostWorker.js" };
/**
 * The review's extraction worker (`src/knowledge/review/extractWorker.ts`, PRD 41 A8): a THIRD entry,
 * started by the extraction pool (`extractPoolHost.ts`) with `worker_threads`. Same options as the
 * extension bundle; `out/` ships in the .vsix, so no `.vscodeignore` entry is needed.
 */
const extractWorker = harness || integration ? null : { ...options, entryPoints: ["src/knowledge/review/extractWorker.ts"], outfile: "out/knowledgeExtractWorker.js" };
/**
 * The run delta's engine worker (`src/runDelta/deltaWorker.ts`, PRD 41 §C14): a FOURTH entry, started per delta by
 * `deltaWorkerHost.ts` with `worker_threads` and terminated when the delta's budget runs out. Same options as the extension.
 */
const deltaWorker = harness || integration ? null : { ...options, entryPoints: ["src/runDelta/deltaWorker.ts"], outfile: "out/runDeltaWorker.js" };
/**
 * The run-outcome labellers' worker (`src/runOutcomes/labelWorker.ts`, PRD 41 §D1): SZZ / revert masking and blame
 * matching run off the extension host's thread. Same options as the extension.
 */
const outcomeWorker = harness || integration ? null : { ...options, entryPoints: ["src/runOutcomes/labelWorker.ts"], outfile: "out/runOutcomeWorker.js" };
/**
 * The L3 analysis worker (`src/knowledge/l3WorkerEntry.ts`): the analyzers, the repo graph's build and the conversion to
 * `Extracted` run here, off the extension host's thread (`l3Worker.ts`, one worker per job, heap-limited, terminated on Stop).
 * Same options as the extension; the bundle must not reach `vscode`.
 */
const l3Worker = harness || integration ? null : { ...options, entryPoints: ["src/knowledge/l3WorkerEntry.ts"], outfile: "out/knowledgeL3Worker.js" };
/**
 * The knowledge graph worker (`src/knowledge/graphWorkerEntry.ts`): every graph build of the extension (the knowledge view, a
 * run delta's sides, the code actions) runs here, off the extension host's thread (`graphWorker.ts`, ONE reused worker,
 * reading the folder's knowledge file through its own read-only connection). Same options; the bundle must not reach `vscode`.
 */
const graphWorker = harness || integration ? null : { ...options, entryPoints: ["src/knowledge/graphWorkerEntry.ts"], outfile: "out/knowledgeGraphWorker.js" };
/**
 * The knowledge file's VACUUM worker (`src/knowledge/vacuumWorkerEntry.ts`): the statement runs here on its own connection,
 * never on the extension host's thread (`vacuumWorker.ts`). Same options; the bundle must not reach `vscode`.
 */
const vacuumWorker = harness || integration ? null : { ...options, entryPoints: ["src/knowledge/vacuumWorkerEntry.ts"], outfile: "out/knowledgeVacuumWorker.js" };
/**
 * The trace recorder (`src/knowledge/traceRecorder/`): four ESM entries that run in the USER's process or vitest,
 * never in the extension host — the `--import` preload, its `module.register` fallback hooks, the Vite plugin and
 * the vitest worker setup file. ESM (`.mjs`) because Node's `--import` and vite's config loader take them natively;
 * `@babel/parser` is bundled in, `vitest`/`vite` are never imported here. A `require` shim covers bundled CJS.
 * `--trace-recorder <outdir>` builds just these into another directory (the end-to-end test).
 */
function traceRecorderBuild(outdir = "out") {
  return {
    entryPoints: {
      traceRecorderPreload: "src/knowledge/traceRecorder/preload.ts",
      traceRecorderHooks: "src/knowledge/traceRecorder/hooks.ts",
      traceRecorderVitest: "src/knowledge/traceRecorder/vitest.ts",
      traceRecorderSetup: "src/knowledge/traceRecorder/setup.ts",
    },
    bundle: true,
    outdir,
    outExtension: { ".js": ".mjs" },
    platform: "node",
    format: "esm",
    target: "node20",
    external: ["vitest", "vite", "vitest/*", "vite/*"],
    alias: sharedPackageAliases,
    nodePaths: peerNodePaths,
    plugins: [agentToolsTsResolve, pinnedMemoryResolve, memoryMcpPackageVersion],
    banner: { js: `import { createRequire as __bfCreateRequire } from "node:module"; const require = __bfCreateRequire(import.meta.url);` },
    logLevel: "warning",
  };
}
const traceRecorder = harness || integration ? null : traceRecorderBuild();

/**
 * The launcher page's `agents` plugin (`src/composerCommands/launcherAgents/plugin.ts`): a BROWSER ES module the
 * launch page imports from its own origin (`createLocalLauncher({ plugins })` serves it), so it is built for the
 * browser, not the extension host, and lands beside the launcher's assets in `out/bfwc/plugins/agents.js`, which
 * `launcherPlugins.ts` reads. Built after `copyLauncherAssets`, which empties `out/bfwc`.
 */
const launcherAgentsPlugin = harness || integration ? null : {
  entryPoints: ["src/composerCommands/launcherAgents/plugin.ts"],
  bundle: true,
  outfile: path.join("out", "bfwc", "plugins", "agents.js"),
  platform: "browser",
  format: "esm",
  target: "es2022",
  alias: sharedPackageAliases,
  nodePaths: peerNodePaths,
  plugins: [agentToolsTsResolve, pinnedMemoryResolve],
  sourcemap: !production,
  // Always minified, not only in a production build: the page downloads this module on every `/launch`, so it is held to a
  // size budget (`launcherAgents/pluginBundleBudget.test.ts`, target 600 KB) in the build a person runs too. A dev build
  // keeps its sourcemap, which is what debugging reads.
  minify: true,
  treeShaking: true,
  legalComments: "none",
  logLevel: "warning",
};

async function copyBfiWasm() {
  const wasm = createRequire(import.meta.url).resolve("@seanhogg/bfi-web/bfi_web_bg.wasm");
  fs.mkdirSync("out", { recursive: true });
  fs.copyFileSync(wasm, path.join("out", "bfi_web_bg.wasm"));
  copyBfiNative();
  copyTeachHelper();
  await copyTreeSitterWasm();
  installBundledAnalyzers();
  copyLauncherAssets();
  await writeManifestSchema();
}

/**
 * The app manifest's JSON schema for VS Code's JSON validation (`contributes.jsonValidation` →
 * `./out/schemas/app.v1.schema.json`, matching `.builderforce/builderforce.json` and the legacy
 * root files): built from the runtime's own `APP_MANIFEST_SCHEMA_V1` (`scripts/manifest-editor-schema.mjs`
 * says what it validates), never a copy kept here.
 */
async function writeManifestSchema() {
  const { APP_MANIFEST_SCHEMA_V1 } = await import("@seanhogg/builderforce-webcontainers-core/manifest");
  const target = path.join("out", "schemas");
  fs.mkdirSync(target, { recursive: true });
  fs.writeFileSync(path.join(target, "app.v1.schema.json"), `${JSON.stringify(manifestEditorSchema(APP_MANIFEST_SCHEMA_V1), null, 2)}\n`);
}

/**
 * The local launcher's browser assets (PRD 31 §W11, `/launch`): `createLocalLauncher` is bundled into
 * `extension.js`, but it SERVES files from the runtime package's `dist/` — the preview origin's
 * `assets.js` (service worker, relay page, process Workers) and the launcher page
 * (`launcher/{index.html,page.js,launcher.css}`). `node_modules/` never ships in the .vsix, so exactly
 * those files are copied to `out/bfwc/` (`out/` ships), and `composerCommands/host.ts` passes that
 * directory as `distDir`. The file list mirrors the launcher's `loadLauncherAssets` (`PAGE_FILES`).
 */
function copyLauncherAssets() {
  const target = path.join("out", "bfwc");
  fs.rmSync(target, { recursive: true, force: true });
  writeIdeLauncherAssets(target);
}

/**
 * The analyzers the VSIX ships (PRD 41 A3): `analyzers/package.json` pins jscpd, knip (oxc-based, no TypeScript), the
 * oxc parser and resolver the in-house import graph runs on, and `typescript@6.0.2` (the type-error delta's `tsc`); they are installed into
 * `out/analyzers/node_modules` (`out/` ships in the .vsix) and `src/diagnostics/bundledAnalyzers.ts` resolves their entry
 * scripts at activation, so no analysis ever downloads from npm. `npm ci` from `analyzers/package-lock.json`. Skipped when
 * the install is already there AND its stamp (`out/analyzers/.install-stamp`, the hash of the copied
 * package.json + lockfile) matches, so a changed pin reinstalls; a failed install fails the build, since a VSIX without its
 * analyzers would report every analyzer `not_measured`.
 *
 * Then every target platform's oxc binding (`scripts/analyzer-bindings.mjs`): `npm ci` installs only this machine's,
 * and the universal VSIX is built on ONE CI runner. They are installed from the lockfile's exact versions into a staging
 * directory (`--force`: a foreign os/cpu is refused otherwise) and checked against the lockfile's integrity before
 * they are copied in. `BFI_NATIVE_TARGET` (a platform-targeted package) narrows it to that target's binding.
 */
function installBundledAnalyzers() {
  const target = path.join("out", "analyzers");
  const installed = path.join(target, "node_modules", "knip", "package.json");
  fs.mkdirSync(target, { recursive: true });
  bundleImportGraph(target);
  fs.copyFileSync(path.join("analyzers", "package.json"), path.join(target, "package.json"));
  const lock = path.join("analyzers", "package-lock.json");
  if (!fs.existsSync(lock)) throw new Error("[esbuild] analyzers/package-lock.json is missing: the bundled analyzers install only from their lockfile");
  fs.copyFileSync(lock, path.join(target, "package-lock.json"));
  const bindings = analyzerBindingSpecs(JSON.parse(fs.readFileSync(lock, "utf8")).packages, process.env.BFI_NATIVE_TARGET);
  const hash = createHash("sha256");
  for (const file of [path.join(target, "package.json"), path.join(target, "package-lock.json")]) hash.update(fs.readFileSync(file));
  hash.update(JSON.stringify(bindings));
  const stamp = hash.digest("hex");
  const stampFile = path.join(target, ".install-stamp");
  const stamped = fs.existsSync(stampFile) && fs.readFileSync(stampFile, "utf8").trim() === stamp;
  if (fs.existsSync(installed) && stamped && !process.env.BF_REINSTALL_ANALYZERS) return;
  const npm = (args, cwd) => spawnSync(process.platform === "win32" ? "npm.cmd" : "npm", args, { cwd, stdio: "inherit", shell: process.platform === "win32" });
  if (npm(["ci", "--omit=dev", "--no-audit", "--no-fund", "--ignore-scripts"], target).status !== 0) {
    throw new Error("[esbuild] could not install the bundled analyzers into out/analyzers");
  }
  installAnalyzerBindings(target, bindings, npm);
  fs.writeFileSync(stampFile, stamp);
}

/**
 * The in-house import graph (`@builderforce/code/importGraph/node`'s CLI) as `<target>/import-graph.mjs`: beside
 * `node_modules`, so its `oxc-parser` / `oxc-resolver` imports resolve to the pinned copies installed there
 * (`bundledAnalyzers.ts` registers it when the file exists). Rebuilt on every build: it is this repository's source,
 * which the install stamp does not cover.
 */
function bundleImportGraph(target) {
  esbuild.buildSync({
    entryPoints: [path.join("..", "..", "packages", "code", "src", "importGraph", "node", "cli.ts")],
    bundle: true,
    outfile: path.join(target, "import-graph.mjs"),
    platform: "node",
    format: "esm",
    target: "node20",
    external: ["oxc-parser", "oxc-resolver"],
    logLevel: "warning",
  });
}

/** Adds the `bindings` the build machine's `npm ci` skipped, each verified against the lockfile, into `<target>/node_modules`. */
function installAnalyzerBindings(target, bindings, npm) {
  const wanted = bindings.filter((b) => !fs.existsSync(path.join(target, "node_modules", b.name, "package.json")));
  if (wanted.length === 0) return;
  const staging = path.join("out", ".analyzer-bindings");
  fs.rmSync(staging, { recursive: true, force: true });
  fs.mkdirSync(staging, { recursive: true });
  fs.writeFileSync(path.join(staging, "package.json"), '{ "private": true }\n');
  try {
    const args = ["install", "--force", "--no-save", "--no-package-lock", "--ignore-scripts", "--no-audit", "--no-fund", ...wanted.map((b) => `${b.name}@${b.version}`)];
    if (npm(args, staging).status !== 0) throw new Error("[esbuild] could not install the analyzers' platform bindings");
    const hidden = path.join(staging, "node_modules", ".package-lock.json");
    const mismatches = bindingMismatches(wanted, fs.existsSync(hidden) ? JSON.parse(fs.readFileSync(hidden, "utf8")).packages : {});
    if (mismatches.length > 0) throw new Error(`[esbuild] analyzer bindings differ from analyzers/package-lock.json:\n  ${mismatches.join("\n  ")}`);
    for (const b of wanted) fs.cpSync(path.join(staging, "node_modules", b.name), path.join(target, "node_modules", b.name), { recursive: true });
  } finally {
    fs.rmSync(staging, { recursive: true, force: true });
  }
}

/**
 * The symbol index's tree-sitter wasm (`@builderforce/code/parse/node` →
 * `grammars.ts` + `node-tree-sitter.ts`): the web-tree-sitter runtime plus the grammars it loads, copied to
 * `out/tree-sitter/` (`out/` ships in the .vsix; activation points the extractor there).
 * The grammar list is IMPORTED from that module (`TREE_SITTER_GRAMMAR_WASMS`, the same
 * constant `agent-runtime/scripts/copy-tree-sitter-wasm.ts` imports), so a grammar added
 * there ships without a second list to remember. Resolved from packages/code, which
 * declares both packages; a machine without them ships the regex extractor, with a warning.
 */
async function copyTreeSitterWasm() {
  const codePackage = path.join(repoRoot, "packages", "code");
  const req = createRequire(path.join(codePackage, "package.json"));
  const { TREE_SITTER_GRAMMAR_WASMS, TREE_SITTER_RUNTIME_WASM } = await treeSitterManifest(codePackage);
  let runtimeWasm;
  let grammarDir;
  try {
    runtimeWasm = path.join(path.dirname(req.resolve("web-tree-sitter")), TREE_SITTER_RUNTIME_WASM);
    grammarDir = path.join(path.dirname(req.resolve("tree-sitter-wasms/package.json")), "out");
  } catch (err) {
    console.warn(`[esbuild] tree-sitter packages not installed (${String(err)}): symbols use the regex extractor.`);
    return;
  }
  const target = path.join("out", "tree-sitter");
  fs.mkdirSync(target, { recursive: true });
  fs.copyFileSync(runtimeWasm, path.join(target, TREE_SITTER_RUNTIME_WASM));
  for (const file of TREE_SITTER_GRAMMAR_WASMS) {
    const from = path.join(grammarDir, file);
    if (fs.existsSync(from)) fs.copyFileSync(from, path.join(target, file));
    else console.warn(`[esbuild] no tree-sitter grammar ${file}: that language's symbols use the regex extractor.`);
  }
}

/**
 * `grammars.ts`'s exports, imported for real. This script is plain Node and cannot
 * import TypeScript, so esbuild bundles the module in memory (with the same `.js` → `.ts`
 * resolver as the extension) and the result is imported from a data URL — no regex over
 * its source, no copy of its list.
 */
async function treeSitterManifest(codePackage) {
  const built = await esbuild.build({
    entryPoints: [path.join(codePackage, "src", "parse", "node", "grammars.ts")],
    bundle: true,
    write: false,
    format: "esm",
    platform: "node",
    target: "node20",
    plugins: [agentToolsTsResolve, pinnedMemoryResolve, memoryMcpPackageVersion],
    logLevel: "silent",
  });
  return import(`data:text/javascript;base64,${Buffer.from(built.outputFiles[0].text).toString("base64")}`);
}

/**
 * Every native engine addon `@seanhogg/bfi-node` vendors, under its tagged name
 * (`out/bfi_node.<platform>-<arch>.node`). The universal .vsix carries all of them; the
 * host worker picks its own at runtime (`@builderforce/agent-tools/node-bfi-host`), and a platform with
 * none runs the wasm. Each is format-checked against its tag first, so a mislabelled
 * binary fails the build instead of reaching Windows' loader (a modal "Bad Image" dialog
 * no try/catch can intercept).
 *
 * `vsce-platform.mjs` sets `BFI_NATIVE_TARGET` to its vsce target (`win32-x64`, `alpine-x64`…):
 * a platform-targeted package then ships only the addon of that exact tag, so an `alpine`
 * target (no musl build) ships none. Unset — the CI universal package — ships them all.
 */
function copyBfiNative() {
  const dir = path.dirname(createRequire(import.meta.url).resolve("@seanhogg/bfi-node/package.json"));
  const addons = copyBfiAddons({ from: dir, to: "out", target: process.env.BFI_NATIVE_TARGET });
  if (!addons.length) console.warn("[esbuild] no bfi-node addon vendored: the host bfi worker will run the wasm.");
}

/**
 * The Teach helper (`packages/bf-teach-helper/bin/<tag>/`, fetched by its `fetch.mjs`), copied to
 * `out/<targets.json out>` — the name `src/experience/teachHelper.ts` loads. Honours the same
 * `BFI_NATIVE_TARGET` as the addons. A binary that is not there is NOT a build failure: the
 * feature then reports "Not available on this system".
 */
function copyTeachHelper() {
  const table = JSON.parse(fs.readFileSync(path.join(repoRoot, "packages", "bf-teach-helper", "targets.json"), "utf8"));
  const target = process.env.BFI_NATIVE_TARGET;
  const wanted = table.targets.filter((t) => !target || t.tag === target);
  for (const stale of table.targets) fs.rmSync(path.join("out", stale.out), { force: true });
  let copied = 0;
  for (const t of wanted) {
    const from = path.join(repoRoot, "packages", "bf-teach-helper", "bin", t.tag, t.binary);
    if (!fs.existsSync(from)) continue;
    fs.copyFileSync(from, path.join("out", t.out));
    copied++;
  }
  if (!copied) console.warn("[esbuild] no Teach helper vendored: self-directed agents will report unsupported.");
}

if (traceOnlyDir !== undefined) {
  await esbuild.build(traceRecorderBuild(traceOnlyDir));
} else if (watch) {
  const ctx = await esbuild.context(options);
  await ctx.watch();
  if (hostWorker) {
    await (await esbuild.context(hostWorker)).watch();
    await copyBfiWasm();
  }
  if (launcherAgentsPlugin) await (await esbuild.context(launcherAgentsPlugin)).watch();
  if (extractWorker) await (await esbuild.context(extractWorker)).watch();
  if (deltaWorker) await (await esbuild.context(deltaWorker)).watch();
  if (outcomeWorker) await (await esbuild.context(outcomeWorker)).watch();
  if (l3Worker) await (await esbuild.context(l3Worker)).watch();
  if (graphWorker) await (await esbuild.context(graphWorker)).watch();
  if (vacuumWorker) await (await esbuild.context(vacuumWorker)).watch();
  if (traceRecorder) await (await esbuild.context(traceRecorder)).watch();
  console.log("[esbuild] watching…");
} else {
  // The bundles are independent (own entry and outfile, none reads another's output), so they build
  // concurrently; the out/ cleanup above has finished. `copyBfiWasm` only needs `out/` to exist, so
  // it chains after the host worker as before. Any failure rejects the `Promise.all`, failing the build.
  await Promise.all([
    esbuild.build(options),
    hostWorker ? esbuild.build(hostWorker).then(() => copyBfiWasm()).then(() => (launcherAgentsPlugin ? esbuild.build(launcherAgentsPlugin) : null)) : null,
    extractWorker ? esbuild.build(extractWorker) : null,
    deltaWorker ? esbuild.build(deltaWorker) : null,
    outcomeWorker ? esbuild.build(outcomeWorker) : null,
    l3Worker ? esbuild.build(l3Worker) : null,
    graphWorker ? esbuild.build(graphWorker) : null,
    vacuumWorker ? esbuild.build(vacuumWorker) : null,
    traceRecorder ? esbuild.build(traceRecorder) : null,
  ]);
  if (!harness && !integration) {
    assertBundledRuntimePaths([
      "out/extension.js",
      ...["bfiHostWorker", "knowledgeExtractWorker", "runDeltaWorker", "runOutcomeWorker", "knowledgeL3Worker", "knowledgeGraphWorker", "knowledgeVacuumWorker"].map((n) => `out/${n}.js`),
    ]);
  }
}
