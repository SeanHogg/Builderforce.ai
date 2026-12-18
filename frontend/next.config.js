/** @type {import('next').NextConfig} */
const createNextIntlPlugin = require('next-intl/plugin');
const fs = require('fs');
const path = require('path');
const { version } = require('./package.json');
const { exportSpecifier, linkedSourceAliases } = require('./scripts/linkedSourceAliases.cjs');

/** WebContainer dev only (`BF_LINKED_SOURCE=1`): the built workspace packages resolve to `src`, not git-ignored `dist`. */
const linkedSource = linkedSourceAliases(__dirname);

/**
 * Version of a workspace package the frontend actually links, so a diagnostics
 * paste can name the Brain and the in-browser runtime without a runtime import
 * of their `package.json` (those packages don't export it).
 *
 * The installed copy wins: that is what the bundle resolves. The sibling
 * checkout is the fallback for a build that hasn't linked `node_modules` yet.
 */
function linkedPackageVersion(name, fallbackFile) {
  const candidates = [
    path.join(__dirname, 'node_modules', '@seanhogg', name, 'package.json'),
    fallbackFile,
  ];
  for (const file of candidates) {
    if (!fs.existsSync(file)) continue;
    const parsed = JSON.parse(fs.readFileSync(file, 'utf8'));
    if (typeof parsed.version === 'string' && parsed.version.length > 0) return parsed.version;
  }
  return '';
}

const brainVersion = linkedPackageVersion(
  'builderforce-brain-embedded',
  path.join(__dirname, '../packages/brain-embedded/package.json'),
);
const dotnetRepair = require('../scripts/lib/dotnetBundleRepair.json');
const runtimeVersion = linkedPackageVersion(
  'builderforce-webcontainers',
  path.join(__dirname, '../../builderforce-webcontainers/packages/browser/package.json'),
);

/**
 * The Node-safe entry of `hast-util-from-html-isomorphic`, resolved once here.
 *
 * That package ships two builds behind export conditions: `browser` uses the
 * DOM (`const parser = new DOMParser()` at MODULE SCOPE), and the default entry
 * uses a pure-JS parser. Next's edge build activates `browser` but NOT `worker`,
 * so every edge route whose graph reaches `rehype-katex` — via our one
 * `markdownPipeline`, and mathematics can appear in markdown anywhere — imported
 * the DOM build into a runtime with no `DOMParser` and threw
 * `ReferenceError: DOMParser is not defined` while EVALUATING the module, before
 * a line of React ran. `/[burnrateDomain]` is the catch-all, so the visible
 * symptom was that every unmatched URL on the site answered 500 instead of the
 * 404 page — `/favicon.ico` included.
 *
 * Resolved from `rehype-katex`'s real directory because pnpm does not hoist it,
 * and by `require.resolve` (whose conditions pick `default`) rather than a
 * hardcoded `.pnpm/<name>@<version>/` path that a bump would silently break.
 */
const nodeSafeFromHtmlIsomorphic = require.resolve(
  'hast-util-from-html-isomorphic',
  { paths: [require('fs').realpathSync(path.join(__dirname, 'node_modules/rehype-katex'))] },
);

/**
 * The same entry, expressed relative to the project root.
 *
 * `turbopack.resolveAlias` interprets every value as project-relative, so the
 * absolute path above arrives as `./repo/frontend/...` and fails to resolve
 * ("server relative imports are not implemented yet"). Only the webpack alias
 * may take the absolute form.
 */
const nodeSafeFromHtmlIsomorphicRelative =
  './' + path.relative(__dirname, nodeSafeFromHtmlIsomorphic).split(path.sep).join('/');

/**
 * Server/edge alias of the knowledge review worker factory to its stub (see the
 * webpack alias below for why). Webpack only — Turbopack's `resolveAlias` matches
 * request strings, not the resolved path of the package's relative import, and its
 * aliases are global rather than per-runtime; dev runs Turbopack and never collects
 * page data, so production (webpack) is the build this protects.
 */
const knowledgeBrowserSrc = path.join(__dirname, '../packages/knowledge-browser/src');
const knowledgeWorkerFactoryStub = path.join(knowledgeBrowserSrc, 'workerFactory.stub.ts');
/**
 * Server/edge alias of the bundled-Monaco loader to its stub: its worker URLs would put every Monaco worker (and
 * their source maps) in the server build, past Cloudflare's 60 MiB source-map ceiling. See bundledMonaco.stub.ts.
 */
const monacoLoaderSrc = path.join(__dirname, 'src/lib/monaco/bundledMonaco');
const monacoLoaderServerAlias = {
  [`${monacoLoaderSrc}$`]: `${monacoLoaderSrc}.stub.ts`,
  [`${monacoLoaderSrc}.ts$`]: `${monacoLoaderSrc}.stub.ts`,
  '@/lib/monaco/bundledMonaco$': `${monacoLoaderSrc}.stub.ts`,
};

const knowledgeWorkerFactoryServerAlias = {
  [`${path.join(knowledgeBrowserSrc, 'workerFactory')}$`]: knowledgeWorkerFactoryStub,
  [`${path.join(knowledgeBrowserSrc, 'workerFactory.ts')}$`]: knowledgeWorkerFactoryStub,
  '@builderforce/knowledge-browser/worker-factory$': knowledgeWorkerFactoryStub,
};

/**
 * ONE copy of the memory packages in every bundle (webpack only).
 *
 * `@seanhogg/builderforce-memory` and `-memory-engine` are dependencies of the
 * frontend AND of the linked packages it bundles (`brain-embedded` above all), and
 * each workspace package has its own `node_modules` (one root `pnpm install`). With
 * `symlinks:false` webpack resolves a bare import from the importer's own
 * `node_modules`, so the same version shipped twice: once from
 * `frontend/node_modules`, once from `packages/brain-embedded/node_modules` — two copies of
 * the engine, its WGSL kernels included, in the shared edge chunk every Worker
 * route carries (and in the browser bundle too). Two module instances of one
 * package also means two of every module-level registry it keeps.
 * (`CanonicalPackagePathsPlugin` below only merges IDENTICAL real directories; a
 * separate install of the same version is a different directory, which this pins.)
 *
 * Every entry the packages export is pinned here to the frontend's installed copy —
 * the one `package.json` declares and the lockfile pins — exactly (`$`), one key per
 * `exports` subpath, so nothing about which subpath resolves to which file changes.
 * Their exports are `import`-only, so there is no condition to choose between.
 *
 * This collapses EVERY consumer onto that one copy — `brain-embedded` and the linked
 * `packages/*` alike. The declared ranges are NOT identical across the workspace
 * (they are bumped separately), so the invariant is: the frontend's installed version
 * must SATISFY every linked package's declared range. A package whose declared range
 * the installed copy does not satisfy FAILS the build (it would otherwise run a version
 * it never asked for); a linked package merely carrying its own differently-versioned
 * install is only warned about, once, since the bundle never loads that copy.
 */
function satisfiesRange(installed, range) {
  try {
    return require('semver').satisfies(installed, range);
  } catch {
    // No semver available: a simple caret check (^Y.M.P: same major, >= declared).
    const caret = /^\^(\d+)\.(\d+)\.(\d+)$/.exec(range);
    if (!caret) return true; // a range shape we cannot judge is not a reason to fail
    const [want, have] = [caret.slice(1, 4).map(Number), installed.split('.').map(Number)];
    if (have[0] !== want[0]) return false;
    for (let i = 1; i < 3; i += 1) if (have[i] !== want[i]) return have[i] > want[i];
    return true;
  }
}

function pinnedPackageAliases(name) {
  const root = path.join(__dirname, 'node_modules', ...name.split('/'));
  const manifestFile = path.join(root, 'package.json');
  if (!fs.existsSync(manifestFile)) {
    console.warn(`[next.config] ${name} is not installed in frontend/node_modules; its copies are not deduplicated.`);
    return {};
  }
  const { exports: exportMap, version } = JSON.parse(fs.readFileSync(manifestFile, 'utf8'));
  // Drift report: a linked package with its own install of a DIFFERENT version.
  const workspace = path.join(__dirname, '..');
  const packagesDir = path.join(workspace, 'packages');
  const linkedRoots = fs.existsSync(packagesDir)
    ? fs.readdirSync(packagesDir, { withFileTypes: true })
      .filter((entry) => entry.isDirectory())
      .map((entry) => path.join(packagesDir, entry.name))
    : [];
  const unsatisfied = [];
  const drifted = [];
  for (const linkedRoot of linkedRoots) {
    const label = path.relative(workspace, linkedRoot);
    const ownManifest = path.join(linkedRoot, 'package.json');
    if (fs.existsSync(ownManifest)) {
      const own = JSON.parse(fs.readFileSync(ownManifest, 'utf8'));
      const declared = { ...own.devDependencies, ...own.peerDependencies, ...own.dependencies }[name];
      if (declared && !satisfiesRange(version, declared)) unsatisfied.push(`${label} declares ${name}@${declared}`);
    }
    const nested = path.join(linkedRoot, 'node_modules', ...name.split('/'), 'package.json');
    if (!fs.existsSync(nested)) continue;
    const nestedVersion = JSON.parse(fs.readFileSync(nested, 'utf8')).version;
    if (nestedVersion !== version) drifted.push(`${label}@${nestedVersion}`);
  }
  if (unsatisfied.length) {
    throw new Error(`[next.config] the frontend installs ${name}@${version}, which does not satisfy: ${unsatisfied.join('; ')}. Bump the frontend's dependency (and its lockfile) or lower the linked package's range.`);
  }
  if (drifted.length) {
    console.warn(`[next.config] ${name}: ${drifted.join(', ')} install a different version; the bundle uses the frontend's ${version}.`);
  }
  const aliases = {};
  for (const [subpath, target] of Object.entries(exportMap ?? {})) {
    const file = typeof target === 'string' ? target : target?.import ?? target?.default;
    if (typeof file !== 'string' || subpath.includes('*')) {
      console.warn(`[next.config] ${exportSpecifier(name, subpath)} is a wildcard or non-string export; it is not pinned.`);
      continue;
    }
    aliases[`${exportSpecifier(name, subpath)}$`] = path.join(root, file);
  }
  return aliases;
}
const memoryPackageAliases = {
  ...pinnedPackageAliases('@seanhogg/builderforce-memory'),
  ...pinnedPackageAliases('@seanhogg/builderforce-memory-engine'),
};

/**
 * Packages whose modules only declare exports (no registration, polyfill or global write at
 * import time), so the server/edge compile may tree-shake whole modules out of their barrels.
 * Matched on the resolved path, so both `node_modules/<pkg>` and the linked source dirs hit.
 * Audit (2026-11-25): no module-scope `globalThis`/`self` writes, `customElements.define` or
 * bare `import './x'` in either package's non-test source. Add a package only after checking
 * it has no import-time side effects.
 */
const SIDE_EFFECT_FREE_SERVER_PACKAGES =
  /[\\/](?:node_modules[\\/]@seanhogg[\\/]builderforce-memory(?:-engine)?|builderforce-memory[\\/]packages[\\/]memory(?:-engine)?)[\\/]/;

/**
 * Every compilation (client, server AND edge): ONE module per physical package directory.
 *
 * `resolve.symlinks = false` (see the webpack hook below) keys every module by the path
 * it was REACHED through, not the file it is. A linked package that is also a dependency
 * of another linked package is therefore two modules: `@seanhogg/builderforce-brain-ui`'s
 * dist reaches `@seanhogg/builderforce-brain-embedded` through its own
 * `node_modules/@seanhogg/builderforce-brain-embedded` symlink, the frontend through
 * `frontend/node_modules/...` — the SAME directory (`packages/brain-embedded/`), bundled twice,
 * and with it every package it resolves below that path (`@seanhogg/builderforce-memory`,
 * `-memory-engine` and their WGSL kernels). Both sat in the root layout's server graph,
 * so every route function of the Cloudflare Worker carried two copies.
 *
 * After resolution, a resource under `<somewhere>/node_modules/<pkg>/` whose package
 * directory is the same real directory as `frontend/node_modules/<pkg>` is re-keyed to
 * the frontend's path. Only identical real directories are merged — same files, same
 * version — so no module changes what it runs; a package installed as a DIFFERENT copy
 * (a separate pnpm store, another version) keeps its own path and is left alone.
 *
 * It MUST run in the client compilation too. The RSC client-reference manifest is keyed
 * by the module paths the SERVER resolved, and the client compiler bundles those exact
 * paths as the client entries. Registered server-only (2026-11-21), the server re-keyed
 * `.pnpm/next@…/node_modules/next` to `frontend/node_modules/next`, so the browser got
 * `layout-router` from the re-keyed path and the app bootstrap from the original one:
 * TWO `app-router-context` modules, the root `LayoutRouterContext` provided by one and
 * read from the other, and every page crashed with "invariant expected layout router to
 * be mounted". Server and client must key modules identically, and Next itself is never
 * re-keyed at all (FRAMEWORK_PACKAGES below): re-keying it in the client split
 * `SearchParamsContext` next.
 */
/**
 * NEVER re-keyed, in any compilation. Next wires its own runtime by absolute paths
 * (entries, aliases, client-reference manifests) that this plugin cannot see all of: re-keying
 * `next` split its router contexts across two module copies — first `LayoutRouterContext`
 * (every page: "invariant expected layout router to be mounted"), then, once the client was
 * re-keyed too, `SearchParamsContext` (`useSearchParams()` returned null in the root layout).
 * React's packages carry module-level state the same way. These resolve exactly as webpack
 * reaches them, as they did before the plugin existed.
 */
const FRAMEWORK_PACKAGES = new Set(['next', 'react', 'react-dom', 'scheduler', 'styled-jsx']);

class CanonicalPackagePathsPlugin {
  constructor(root) {
    this.nodeModules = path.join(root, 'node_modules');
    this.canonicalByRoot = new Map();
  }

  canonicalRoot(packageRoot, name) {
    if (this.canonicalByRoot.has(packageRoot)) return this.canonicalByRoot.get(packageRoot);
    const own = path.join(this.nodeModules, name);
    let canonical = null;
    if (!FRAMEWORK_PACKAGES.has(name) && own !== packageRoot && fs.existsSync(own) && fs.existsSync(packageRoot)) {
      canonical = fs.realpathSync(own) === fs.realpathSync(packageRoot) ? own : null;
    }
    this.canonicalByRoot.set(packageRoot, canonical);
    return canonical;
  }

  apply(compiler) {
    const name = 'CanonicalPackagePathsPlugin';
    compiler.hooks.normalModuleFactory.tap(name, (factory) => {
      factory.hooks.afterResolve.tap(name, (resolveData) => {
        const data = resolveData.createData;
        const resource = data && data.resource;
        if (typeof resource !== 'string') return;
        // The LAST `node_modules/<pkg>` in the path is the package that owns the file.
        const match = /^(.*[\\/]node_modules[\\/])((?:@[^\\/]+[\\/])?[^\\/]+)(?=[\\/])/.exec(resource);
        if (!match) return;
        const packageRoot = match[1] + match[2];
        const canonical = this.canonicalRoot(packageRoot, match[2].split('\\').join('/'));
        if (!canonical) return;
        const rekey = (value) => (typeof value === 'string' ? value.split(packageRoot).join(canonical) : value);
        data.resource = rekey(data.resource);
        data.request = rekey(data.request);
        data.userRequest = rekey(data.userRequest);
        if (data.resourceResolveData) {
          for (const key of ['path', 'descriptionFilePath', 'descriptionFileRoot']) {
            data.resourceResolveData[key] = rekey(data.resourceResolveData[key]);
          }
        }
      });
    });
  }
}

// next-intl: points the plugin at the per-request locale/message resolver.
const withNextIntl = createNextIntlPlugin('./src/i18n/request.ts');
/**
 * Dev-only `connect-src` additions.
 *
 * It was the single literal `http://localhost:8787`, and a local API on any
 * other port was blocked by CSP with no clue in the failure: the request never
 * leaves the page, so the console says "refused to connect" and the feature
 * (guest chat, the diagnostics catalog, anything through the gateway) just does
 * nothing. `wrangler dev` picks a free port when 8787 is taken, and the api,
 * agent-runtime and worker packages each run one — so pinning one number was
 * always going to be wrong for somebody.
 *
 * Any loopback port and scheme, development only. Production keeps `'self'
 * https: wss:` exactly as before, so this loosens nothing that ships.
 */
const developmentConnectOrigins = process.env.NODE_ENV === 'development'
  ? ' http://localhost:* http://127.0.0.1:* ws://localhost:* ws://127.0.0.1:*'
  : '';

/**
 * SEC-G019: the main origin's script-src carries NO `'unsafe-eval'` in production.
 *
 * Only `next dev` keeps it: its webpack dev build evaluates modules through `eval` for
 * source maps and HMR. Google Tag Manager does not need it — the live container has no
 * Custom JavaScript variables (confirmed 2026-12-18), and those are the only GTM feature
 * that evals. `'wasm-unsafe-eval'` stays: WASM compilation is a separate keyword.
 */
const developmentScriptEval = process.env.NODE_ENV === 'development' ? " 'unsafe-eval'" : '';

/**
 * The notebook kernel worker (src/lib/canvasNotebook.ts → public/workers/notebook-worker.js)
 * is the one script that needs eval: it compiles each cell with `new Function`. It used to
 * be a `blob:` worker, and a worker created from a local-scheme URL (blob:, data:) INHERITS
 * its creator's CSP, which is why the whole page carried `'unsafe-eval'`. A dedicated worker
 * loaded from an http(s) URL instead gets the CSP delivered with its OWN script response
 * (CSP3 §4.2.2 "Initialize a global object's CSP list"; MDN "Content-Security-Policy → Workers":
 * "Workers are in general not governed by the content security policy of the document that
 * created them"). So `'unsafe-eval'` is granted on this one path and nothing broader:
 * `default-src 'none'` also refuses every fetch the worker could make. The creating page
 * admits the script itself through its `worker-src 'self'`.
 *
 * Production: Cloudflare's asset layer serves public/ files WITHOUT running the Worker, so
 * the header there comes from `public/_headers` (an identical entry, kept in parity by
 * src/lib/cspUnsafeEval.test.ts). The rule in headers() below covers `next dev`.
 *
 * The BuilderForce WebContainers check worker (`@seanhogg/builderforce-webcontainers/check`,
 * dist/check/worker.js, which also compiles code with `new Function`) DOES run on this
 * origin: siteTools.ts calls `createChecker()`, which builds it with
 * `new Worker(new URL('./worker.js', import.meta.url))`, so webpack emits it as a hashed
 * `/_next/static/…` chunk loaded by URL, not blob. Its CSP is therefore its own response's:
 * in production `/_next/static/*` comes from the asset layer, whose `_headers` sets no CSP
 * on it, so removing `'unsafe-eval'` from the page does not reach it; in `next dev` the page
 * rule below still matches it and keeps `'unsafe-eval'` there. The app runtime's process
 * workers (process-worker.js and friends, which also eval) run on preview.builderforce.ai,
 * the preview relay's origin, under that origin's own headers — never under this CSP.
 */
const NOTEBOOK_WORKER_PATH = '/workers/notebook-worker.js';
const NOTEBOOK_WORKER_CSP = "default-src 'none'; script-src 'unsafe-eval'";

const nextConfig = {
  env: {
    NEXT_PUBLIC_APP_VERSION: version,
    NEXT_PUBLIC_APP_BUILD_ID: process.env.NODE_ENV === 'development' ? 'dev' : process.env.GITHUB_SHA?.match(/^[a-f0-9]{12}/i)?.[0] || '',
    NEXT_PUBLIC_BRAIN_VERSION: brainVersion,
    NEXT_PUBLIC_RUNTIME_VERSION: runtimeVersion,
    NEXT_PUBLIC_DOTNET_BUNDLE_VERSION: runtimeVersion === dotnetRepair.runtimeVersion ? dotnetRepair.bundleVersion : runtimeVersion,
  },
  // The Worker deploys no image optimizer (OpenNext would need a Cloudflare Images
  // binding for /_next/image), so optimized <Image> requests would 404 and render
  // broken. Serve images unoptimized — they emit plain <img src> tags.
  images: { unoptimized: true },
  // The release workflow lints and type-checks on runners of their own (verify-frontend
  // in .github/workflows/release.yml), alongside this build instead of inside it, where
  // they were ~2 minutes of the critical path. It sets this flag for the build only, so
  // a `next build` anywhere else still gates on both.
  eslint: { ignoreDuringBuilds: process.env.NEXT_SKIP_BUILD_CHECKS === '1' },
  typescript: { ignoreBuildErrors: process.env.NEXT_SKIP_BUILD_CHECKS === '1' },
  transpilePackages: [...new Set(['@monaco-editor/react', 'monaco-editor', '@seanhogg/builderforce-studio', '@seanhogg/builderforce-sdk', '@seanhogg/builderforce-brain-ui', ...linkedSource.transpilePackages])],
  // The shared shell reaches the 3D canvas. Compile only the drei exports it imports.
  experimental: { optimizePackageImports: ['@react-three/drei'] },
  // Turbopack powers local development. Keep its behavior aligned with the
  // webpack production build below: resolve linked workspace packages from the
  // monorepo root, and prevent browser bundles from following Transformers.js
  // into Node-only native bindings.
  turbopack: {
    root: path.join(__dirname, '..'),
    resolveAlias: {
      // Turbopack resolves linked packages from their physical workspace paths,
      // where pnpm's host-created dependency symlinks are not valid inside the
      // Linux container. Route their runtime imports back through the canonical
      // frontend dependency graph (the same behavior webpack's symlinks:false
      // provides below).
      '@huggingface/transformers': './node_modules/@huggingface/transformers/dist/transformers.web.js',
      '@seanhogg/builderforce-brain-embedded': '../packages/brain-embedded/dist/index.mjs',
      '@seanhogg/builderforce-brain-embedded/bfi': '../packages/brain-embedded/dist/bfi.mjs',
      '@seanhogg/builderforce-brain-embedded/pendingWords': '../packages/brain-embedded/dist/pendingWords.mjs',
      '@seanhogg/builderforce-brain-embedded/composerCommands': '../packages/brain-embedded/dist/composerCommands.mjs',
      // The vendored WebGPU engine (PRD 34): its glue, and the module whose relative
      // `new URL('./bfi_web_bg.wasm', import.meta.url)` emits the binary as an asset.
      // Webpack needs neither — it follows the `link:` like any package.
      '@seanhogg/bfi-web': '../packages/bfi-web/bfi_web.js',
      '@seanhogg/bfi-web/wasm-url': '../packages/bfi-web/wasm-url.js',
      '@seanhogg/builderforce-sdk': '../packages/sdk/dist/index.mjs',
      '@seanhogg/builderforce-studio': '../packages/studio/dist/index.mjs',
      '@seanhogg/builderforce-studio/react': '../packages/studio/dist/react.mjs',
      '@seanhogg/builderforce-studio/voice': '../packages/studio/dist/voice.mjs',
      '@seanhogg/builderforce-studio/styles.css': '../packages/studio/dist/styles.css',
      'mp4-muxer': './node_modules/mp4-muxer/build/mp4-muxer.mjs',
      'webm-muxer': './node_modules/webm-muxer/build/webm-muxer.mjs',
      'onnxruntime-node': './src/lib/turbopackEmptyModule.ts',
      'onnxruntime-web': './node_modules/onnxruntime-web/dist/ort.bundle.min.mjs',
      // @webdit/runtime (bundled into studio) imports this subpath; pin it to the frontend's one ORT version.
      'onnxruntime-web/webgpu': './node_modules/onnxruntime-web/dist/ort.webgpu.bundle.min.mjs',
      // Same DOM-build problem as the webpack alias below; dev runs turbopack, and
      // turbopack aliases are global rather than per-runtime. The default entry
      // works in every runtime, so the only cost is a slightly larger dev client
      // bundle — and dev SSR now behaves like production.
      'hast-util-from-html-isomorphic': nodeSafeFromHtmlIsomorphicRelative,
      // `@builderforce/knowledge-graph-view` is source-only with these as PEERS and no
      // install of its own: its imports resolve to the frontend's one copy (webpack: the
      // `resolve.modules` fallback below).
      three: './node_modules/three/build/three.module.js',
      '@react-three/fiber': './node_modules/@react-three/fiber/dist/react-three-fiber.esm.js',
      '@react-three/drei': './node_modules/@react-three/drei/index.js',
      '@react-three/rapier': './node_modules/@react-three/rapier/dist/react-three-rapier.esm.js',
      // The stage's mono labels (PRD 43 B3): imported directly, never through drei.
      'troika-three-text': './node_modules/troika-three-text/dist/troika-three-text.esm.js',
      '@seanhogg/builderforce-memory/knowledge': './node_modules/@seanhogg/builderforce-memory/dist/knowledge/index.js',
      '@seanhogg/builderforce-memory/ingest': './node_modules/@seanhogg/builderforce-memory/dist/ingest/index.js',
      // `@builderforce/agent-run` (the canvas's one agent) binds the packer and the fold.
      '@seanhogg/builderforce-memory/handoff': './node_modules/@seanhogg/builderforce-memory/dist/handoff/index.js',
      '@seanhogg/builderforce-memory/working': './node_modules/@seanhogg/builderforce-memory/dist/working/index.js',
      // PRD 41 D13: the ONE stats home — knowledge-graph-view, learned-routing, prefetch,
      // difficulty-router and pipeline-route import it from source; it reaches the engine
      // only through the engine's light `./ml/classical` subpath.
      '@seanhogg/builderforce-memory/stats': './node_modules/@seanhogg/builderforce-memory/dist/stats/index.js',
      'react-markdown': './node_modules/react-markdown/index.js',
      'remark-gfm': './node_modules/remark-gfm/index.js',
      sharp: './src/lib/turbopackEmptyModule.ts',
      // Last, so with BF_LINKED_SOURCE=1 the `src` entries replace the `dist` ones above.
      ...linkedSource.turbopack,
    },
  },
  webpack(config, { isServer, webpack }) {
    // pnpm + linked workspace packages: when webpack follows the symlinked
    // package into its real .pnpm/<hash>/ location, peer-dep resolution
    // from that deep path fails to find sibling packages. symlinks:false
    // keeps the symlink path during resolution so module lookup walks the
    // declared path's parents — which are inside frontend/node_modules
    // where both packages exist together.
    config.resolve.symlinks = false;
    // Source-only packages with PEER dependencies and no install of their own
    // (`@builderforce/knowledge-graph-view`: react, three, @react-three/*, memory) resolve
    // their bare imports from the frontend's node_modules. Appended, so every module that
    // resolves today resolves the same way; only a lookup that would otherwise FAIL from a
    // package directory falls through to here.
    const frontendModules = path.join(__dirname, 'node_modules');
    const mcpSdk = path.join(__dirname, '../packages/builderforce-mcp/node_modules/@modelcontextprotocol/sdk');
    // With symlinks disabled these packages start at their linked paths. Resolve their
    // transitive dependencies (including drei's three-stdlib) from their own pnpm install.
    const linkedModules = [mcpSdk, path.join(frontendModules, '@react-three/drei')]
      .filter(location => fs.existsSync(location))
      .map(location => path.resolve(fs.realpathSync(location), '../..'));
    config.resolve.modules = [...(config.resolve.modules ?? ['node_modules']), frontendModules, ...linkedModules,
      // Webpack keeps symlink paths for React identity. pnpm's transitive runtime
      // packages (for example fiber's its-fine) live at this fallback location.
      path.join(frontendModules, '.pnpm', 'node_modules')];
    // NodeNext source packages: `./x.js` on disk is `./x.ts`.
    //
    // The source-only packages under `packages/` are consumed as TypeScript (their
    // `exports` point at `src/`, they have no `dist`), and a package written for
    // NodeNext spells its own relative imports with the `.js` extension it WILL have
    // once emitted. No bundler maps that back on its own, so `@builderforce/agent-loop`
    // reached this build resolving its own `./loop.js`, `./parseToolCall.js` and
    // `./openaiCodec.js` to nothing — three `Module not found`s from a package whose
    // files are all present and correct, and the deploy died at the Next build with
    // the failure looking like a missing file.
    //
    // `esbuild.mjs` and both `vitest.config.ts` already solve this with a resolver
    // scoped by importer to `sourcePackageRoots()`; this build cannot import that ESM
    // registry (this config is CommonJS) and does not need to. Webpack's
    // `extensionAlias` states the same rule declaratively, and listing `.js` FIRST
    // makes it purely additive: anything that resolves today still resolves the same
    // way, and only a `.js` specifier that would otherwise FAIL falls through to the
    // TypeScript source. That also means the next source package is covered without a
    // list to update here — the same property deriving the roots buys the others.
    config.resolve.extensionAlias = {
      ...config.resolve.extensionAlias,
      '.js': ['.js', '.ts', '.tsx'],
      '.mjs': ['.mjs', '.mts'],
    };
    // @huggingface/transformers (pulled in transitively by the linked
    // @seanhogg/builderforce-studio voice/video engine) ships a Node build that
    // imports the native `onnxruntime-node` binding and `sharp`. Neither is
    // usable in the browser/edge bundle this app ships — webpack chokes trying
    // to parse the `.node` binaries. Stub both to `false` so the bundle uses the
    // browser inference path (onnxruntime-web, a studio peerDependency) instead.
    // This is the transformers.js-recommended Next.js config.
    config.resolve.alias = {
      ...config.resolve.alias,
      'onnxruntime-node$': false,
      ...memoryPackageAliases,
      ...linkedSource.webpack,
      // Linked packages have their own development installs. With
      // `symlinks:false`, resolving `onnxruntime-web` from one of those packages
      // can pair that nested runtime with a different hoisted
      // `onnxruntime-common`, causing missing-export failures at build time.
      // Keep every browser consumer on the frontend's pinned, self-contained
      // bundle, matching the Turbopack alias above.
      // Client only: the server stubs every onnxruntime-web import below, and webpack
      // takes the FIRST matching alias, so this exact-match key must not exist there.
      ...(isServer ? {} : { 'onnxruntime-web$': path.resolve(__dirname, 'node_modules/onnxruntime-web/dist/ort.bundle.min.mjs'), 'onnxruntime-web/webgpu$': path.resolve(__dirname, 'node_modules/onnxruntime-web/dist/ort.webgpu.bundle.min.mjs') }),
      sharp$: false,
      // Client only: `src/infrastructure/http/publishedAsset.ts` imports OpenNext's
      // `getCloudflareContext` on demand, on the server. The package entry also holds the
      // dev bootstrap that loads wrangler, which has no business in a browser chunk.
      ...(isServer ? {} : { '@opennextjs/cloudflare$': false }),
      // Server AND edge only: the browser build of this package touches the DOM
      // at module scope and cannot be evaluated in either. The client bundle is
      // deliberately left alone — the browser build exists to keep that bundle
      // small, and the browser is the one place it is correct.
      ...(isServer ? { 'hast-util-from-html-isomorphic$': nodeSafeFromHtmlIsomorphic } : {}),
      // Server AND edge only: the knowledge review worker factory becomes its stub.
      // `new Worker(new URL(…, import.meta.url))` makes webpack emit a worker chunk
      // LOADER (`document.baseURI`) statically, whatever guard wraps the call, and the
      // module is reachable from edge routes (/dashboard, /insights/*, /projects/[id] …
      // through lib/knowledge and CanvasKnowledgeSurface). That loader landed in the
      // shared edge runtime and `next build` died collecting page data with
      // `ReferenceError: document is not defined`. The factory is the ONLY module that
      // names the worker by URL (guarded by the package's workerFactory.test.ts); the
      // stub throws and the review runs in-thread. The client keeps the real factory.
      // Keys are absolute (the package imports it relatively, so webpack matches the
      // joined path; the extensionless form is what `./workerFactory` produces) plus
      // the bare subpath export.
      ...(isServer ? knowledgeWorkerFactoryServerAlias : {}),
      // Server AND edge only: the bundled-Monaco loader becomes its stub (see monacoLoaderServerAlias).
      ...(isServer ? monacoLoaderServerAlias : {}),
      // Server AND edge only: the in-browser inference runtimes become empty modules.
      // Each names its binary with `new URL('<x>.wasm', import.meta.url)` — onnxruntime-web
      // (~46 MB across its jsep + asyncify builds, reached through transformers.js, the
      // studio voice/LoRA engines and `@webdit/runtime`) and the vendored WebGPU `bfi` engine (PRD 34,
      // 3.7 MB, in its glue and in `wasm-url`). On the edge build that URL makes the wasm
      // an ASSET of the function, and because these modules are reachable from the root
      // layout, all ~165 edge functions carried every copy: the deploy build ran out of
      // heap collecting ~7.6 GB of them. None of these runs on the server (every caller
      // touches them inside a function, and localFirst probes there as "no local
      // runtime"), so stubbing them costs nothing; the browser bundle still emits each
      // binary once, under `static/media`.
      ...(isServer
        // Prefix keys (no `$`), so subpaths are stubbed too: `@webdit/runtime` (under
        // both studio packages) imports `onnxruntime-web/webgpu`, the build that carries
        // the jsep/asyncify binaries, and `@seanhogg/bfi-web/wasm-url` is a subpath.
        ? Object.fromEntries([
            'onnxruntime-web',
            '@huggingface/transformers',
            '@seanhogg/bfi-web',
            // WebLLM (PRD 34 page engine, ~6 MB): no asset, but it sat in the one shared
            // edge chunk every function carries — 165 copies, 1.3 GB of the ~2 GB of edge
            // JS the deploy build reads into memory.
            '@mlc-ai/web-llm',
            // pdf.js (via `unpdf`, ~1.6 MB): `@builderforce/agent-tools`' document reader
            // imports it lazily to read an attached PDF in the browser, but the root layout
            // reaches that module (builderforceApi → agent-tools/knowledge), so it sat in the
            // shared edge chunk of every function and pushed the Worker past Cloudflare's
            // 10 MiB ceiling. No server render reads a PDF; the reader already turns a
            // missing engine into `DocumentEngineUnavailable`.
            'unpdf',
            // Monaco (~10 MB with its workers): the editors are `ssr: false` and y-monaco binds only in a
            // browser effect, so no server render evaluates it.
            'monaco-editor',
            'y-monaco',
          ].map((specifier) => [specifier, false]))
        : {}),
    };
    // Server only: ONE copy of the default-locale catalog per function.
    //
    // `@/i18n/catalog` statically imports the English catalog (`en.json`, ~1.9 MB) and is reached
    // from BOTH App Router layers — the server-component layer (`i18n/request.ts`,
    // `getTranslations`) and the client/SSR layer (`LocaleProvider`). Webpack keys a
    // module by layer, so every server-translating route carried the catalog TWICE
    // (two ~1.5 MB chunks, ~0.5 MiB compressed each) in a Worker that must stay under
    // 10 MiB. JSON has no imports and no React conditions, so it is layer-agnostic:
    // pinning it to Next's `shared` layer — what Next itself does for its
    // AsyncLocalStorage modules — makes both layers resolve the same module.
    if (isServer) {
      config.module.rules.push({
        test: /[\\/]src[\\/]i18n[\\/]messages[\\/]en\.json$/,
        layer: 'shared',
      });
      // Server AND edge only: the memory packages are side-effect free, so webpack may drop
      // re-exported modules nothing uses. Without this the root barrel of
      // `-memory-engine` (reached at module scope from brain-embedded's localSuccess
      // router, which ConditionalAppShell pulls into every route) kept every WGSL kernel
      // in the shared edge chunk — the bulk of REL-G005's overage. Not stubbed like the
      // inference runtimes above: localSuccess calls into the engine at module scope.
      // The client compile is left alone, as with the other server-only rules here.
      config.module.rules.push({
        test: SIDE_EFFECT_FREE_SERVER_PACKAGES,
        sideEffects: false,
      });
    }
    // EVERY compilation — client included. See the class comment for why it may never
    // be server-only again.
    config.plugins.push(new CanonicalPackagePathsPlugin(__dirname));
    // Silence unactionable "Critical dependency" warnings emitted from inside
    // third-party deps we don't control: @huggingface/transformers uses a
    // dynamic `require(expr)` and reads `import.meta` directly, and
    // @seanhogg/builderforce-memory's HF publish path does the same. These are
    // browser/edge-unused code paths (stubbed above) — the warnings are pure
    // noise and cannot be fixed in our source, so filter them out.
    config.ignoreWarnings = [
      ...(config.ignoreWarnings || []),
      { message: /Critical dependency: the request of a dependency is an expression/ },
      { message: /Critical dependency: Accessing import\.meta directly is unsupported/ },
    ];
    return config;
  },
  async rewrites() {
    // A WebContainer preview serves the API on this origin at /gateway: the dev server forwards it to the API
    // service (the manifest sets BF_GATEWAY_PROXY), so a server-side render and the browser reach it alike.
    const target = process.env.BF_GATEWAY_PROXY?.trim()
    return target ? [{ source: '/gateway/:path*', destination: `${target.replace(/\/+$/, '')}/:path*` }] : []
  },
  async redirects() {
    // Rebrand: the CoderClaw marketing route moved to /agents (BuilderForce Agents).
    return [
      { source: '/coderclaw', destination: '/agents', permanent: true },
      { source: '/coderclaw/:path*', destination: '/agents/:path*', permanent: true },
      // The guided demo deck moved from /marketing to /demo.
      { source: '/marketing', destination: '/demo', permanent: true },
      // Preserve published documentation links to public pages that moved.
      { source: '/privacy', destination: '/legal/privacy-rights', permanent: true },
      { source: '/showcase', destination: '/agents/showcase', permanent: true },
      { source: '/trust', destination: '/legal/compliance', permanent: true },
      // Workforce sub-views replaced the old standalone routes. Keep published
      // blog links and external bookmarks working while preserving the tab.
      { source: '/chats', destination: '/workforce?tab=chats', permanent: true },
      { source: '/approvals', destination: '/workforce?tab=approvals', permanent: true },
    ]
  },
  async headers() {
    return [
      {
        // Pages + assets: COOP required for popups; COEP=credentialless allows
        // cross-origin fonts/images while still enabling SharedArrayBuffer (WebGPU).
        source: '/((?!api/).*)',
        headers: [
          { key: 'Cross-Origin-Opener-Policy', value: 'same-origin' },
          { key: 'Cross-Origin-Embedder-Policy', value: 'credentialless' },
        ],
      },
      {
        // Baseline security hardening (L2): clickjacking protection + a pragmatic
        // CSP. Deliberately EXCLUDES /embed — those routes are framed cross-origin
        // by host apps (BurnRateOS, the VS Code webview) and set their OWN
        // `frame-ancestors` CSP in middleware.ts; adding X-Frame-Options:SAMEORIGIN
        // or frame-ancestors 'self' here would break that framing. /embed keeps the
        // COOP/COEP rule above but is left out of this one so middleware stays
        // authoritative for its framing. api/ is excluded as before. The notebook
        // worker is excluded too, by its exact file (workers/notebook-worker.js, so
        // near-misses like notebook-workerX or notebook-worker.js.map keep the page
        // CSP): it gets its own CSP (the rule after this one), and two CSP headers
        // on one response are both enforced, so the page's would still forbid the
        // eval the worker exists to do.
        source: '/((?!api/|embed|workers/notebook-worker\\.js$).*)',
        headers: [
          { key: 'X-Frame-Options', value: 'SAMEORIGIN' },
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
          {
            // Pragmatic (non-nonce) CSP: strict enough to block frame-based
            // clickjacking, base-tag hijacking and plugin/object injection, while
            // permissive enough for what the app genuinely loads —
            //   • GTM/GA (script + connect + noscript frame)
            //   • Cloudflare Web Analytics (static.cloudflareinsights.com/beacon.min.js) —
            //     auto-injected by Cloudflare into responses from the deployed Worker,
            //     so it is never in our source and must be allowlisted here or every
            //     page logs a CSP violation. Its RUM POST is covered by `connect-src https:`.
            //   • WASM + blob workers (onnxruntime-web, Monaco, transformers.js, BuilderForce
            //     WebContainers' esbuild-wasm and type-check workers)
            //   • the in-browser app preview — BuilderForce WebContainers' relay and preview
            //     frames on preview.builderforce.ai, covered by `frame-src https:`
            //   • WebRTC/relay sockets (wss:) for meetings, execution steering, live rooms
            //   • cdn.builderforce.ai — the Insights loader/recorder on builderforce.ai
            //     itself and the replay player bundle + stylesheet (PRD 33 D5, D17)
            //   • on-device models (PRD 34): weights from huggingface.co (redirected to
            //     its *.hf.co CDN) and WebLLM's model libraries from
            //     raw.githubusercontent.com are credential-free CORS fetches covered by
            //     `connect-src https:` (and admitted by COEP credentialless); WebLLM and
            //     the WebGPU `bfi` compile them under 'wasm-unsafe-eval'
            // 'unsafe-inline' is required because the app styles via inline
            // style={} and injects inline <script> (theme anti-FOUC, GTM loader);
            // a nonce CSP is impractical across the statically-prerendered shell.
            key: 'Content-Security-Policy',
            value: [
              "default-src 'self'",
              "base-uri 'self'",
              "object-src 'none'",
              "frame-ancestors 'self'",
              // No 'unsafe-eval' outside `next dev` (SEC-G019, see developmentScriptEval).
              `script-src 'self' 'unsafe-inline'${developmentScriptEval} 'wasm-unsafe-eval' blob: https://www.googletagmanager.com https://www.google-analytics.com https://ssl.google-analytics.com https://static.cloudflareinsights.com https://cdn.builderforce.ai`,
              // Fonts are system stacks (`--font-sans` in globals.css) plus
              // JetBrains Mono self-hosted by `next/font/google`, so 'self' is
              // the whole font surface — no third-party font origin is loaded.
              // cdn.builderforce.ai serves the replay player's rrweb stylesheet.
              "style-src 'self' 'unsafe-inline' https://cdn.builderforce.ai",
              "font-src 'self' data:",
              "img-src 'self' data: blob: https:",
              "media-src 'self' blob: data: https:",
              "worker-src 'self' blob:",
              "child-src 'self' blob:",
              // `https:` is what lets the Creation Canvas frame an arbitrary web
              // page in a Web page panel — the feature IS "load any page onto the
              // board", so no allowlist can express it. Each frame is sandboxed
              // and cross-origin, so it reads nothing of ours; our own
              // clickjacking protection is `frame-ancestors`, which is unchanged.
              "frame-src 'self' blob: https: https://www.googletagmanager.com",
              `connect-src 'self' https: wss:${developmentConnectOrigins}`,
              "manifest-src 'self'",
            ].join('; '),
          },
        ],
      },
      {
        // The notebook kernel worker's own CSP (SEC-G019, see NOTEBOOK_WORKER_CSP). Mirrors
        // the `public/_headers` entry, which is what serves it in production.
        source: NOTEBOOK_WORKER_PATH,
        headers: [
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'Content-Security-Policy', value: NOTEBOOK_WORKER_CSP },
        ],
      },
    ]
  },
}

module.exports = withNextIntl(nextConfig)
