import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { canvasPaths, collectCanvasNamespaces } from './src/canvas/messageNamespaces';
// The Model Studio reads its keys through a `t` port, not `useTranslations('<ns>')`, so its namespaces are named by the package.
import { MODEL_STUDIO_NAMESPACES } from '../../../packages/model-studio/src/namespaces';
import { PINNED_INSTALL_PACKAGES, frontendSourceAlias, pinnedInstallVitePlugin, sourcePackageAliases } from '../../../scripts/sourcePackages.mjs';
// The SAME hash the extension host stamps (see esbuild.mjs), so the two ids are
// comparable rather than merely both present.
import { computeBuildId } from '../buildId.mjs';
import { bundleNotices, NOTICES_FILE } from '../../../scripts/lib/bundleNotices.mjs';
import { collectInputs, writeNotices } from '../../../scripts/lib/rollupInputs.mjs';
// Records what this build read, so an unchanged tree skips the next one (`buildInputs.mjs`).
import { inlinedVersionFiles } from './buildInputs.mjs';
import { buildInputsStamp, collectWorkerInputs } from './buildInputsStamp';

/**
 * Builds THE webview into `../media/webview/`.
 *
 * ── WHY THERE IS ONLY ONE OF THESE NOW ───────────────────────────────────────
 * There used to be two configs, because there were two webviews: a hand-rolled
 * chat panel and a Creation Canvas panel. That split was the editor asserting
 * something the product does not believe — that a chat and a canvas are different
 * kinds of place. They are not: chat is the canvas's zero-object SURFACE
 * (`frontend/src/lib/canvasSurfaces.ts`), and the editor now renders one panel
 * whose centre is whichever surface the user is on.
 *
 * The old split had one real argument behind it: the canvas pulls in xyflow, xlsx
 * and mermaid, and a chat panel should not pay to parse them. The merge ANSWERS that
 * argument by dissolving it — there is no chat panel any more, only a board opened at
 * its chat surface, so the board is the app in both cases and the entry chunk is the
 * board's. Opening at chat now costs what opening the canvas always cost.
 *
 * What the merge removes is the duplication: a second React runtime, a second
 * Tailwind pipeline, a second HTML shell, a second copy of every shared component.
 * What code-splitting still buys is the OPTIONAL heavy features — the Evermind
 * engines, the voice studio, mermaid, the 3D world — which most sessions never open
 * and which stay out of the entry (see `output` below).
 *
 * The canvas rendered in VS Code is not a port of the web canvas — it IS the web
 * canvas. This config compiles `frontend/src/components/creation-canvas/**` and
 * its ~118-module import closure directly, so there is exactly one implementation
 * of the board, the 66 object kinds, the inspector, the Brain dock, the 3D view,
 * the workflow editor and the Evermind adapter studio. A feature added on the web
 * appears here on the next build; there is no second copy to keep in sync.
 *
 * Three things stand between that source and a plain Vite bundle, and all three
 * are handled by alias:
 *
 *   next-intl       → `use-intl`, which is what next-intl's client hooks re-export
 *   next/navigation → a router that hands navigations to the extension host
 *   next/link       → an anchor that does the same
 *
 * Everything else in the closure is ordinary client React and `fetch`, including
 * the API client — it authenticates through `setEmbedAuth()`, the token override
 * `auth.ts` already exposes for embedded surfaces.
 */

const HERE = fileURLToPath(new URL('.', import.meta.url));
const REPO_ROOT = path.resolve(HERE, '../../..');

/** First package.json in `files` that carries a version string, or ''. */
function firstPackageVersion(files: string[]): string {
  for (const file of files) {
    if (!fs.existsSync(file)) continue;
    const parsed = JSON.parse(fs.readFileSync(file, 'utf8')) as { version?: unknown };
    if (typeof parsed.version === 'string' && parsed.version.length > 0) return parsed.version;
  }
  return '';
}

// The webview compiles the web frontend, so its uiVersion is that package — not
// a dash. Brain and the in-browser runtime are the same stamps the web build
// inlines, so a canvas paste from the editor names the same kernels.
// The files are listed once, in `buildInputs.mjs`, which also hashes them into the build stamp.
const versionFiles = inlinedVersionFiles();
const webviewUiVersion = firstPackageVersion(versionFiles.ui);
const webviewBrainVersion = firstPackageVersion(versionFiles.brain);
const webviewRuntimeVersion = firstPackageVersion(versionFiles.runtime);
const FRONTEND_SRC = path.join(REPO_ROOT, 'frontend/src');
/**
 * The extension package — the install whose `package.json` declares the memory range that
 * `check-installed-ranges` holds packaging to. Every `PINNED_INSTALL_PACKAGES` import
 * (memory, memory-engine, any subpath) resolves from HERE, whoever imports it: a source-only
 * package's own `node_modules` copy is never bundled beside it (the esbuild half's pin, the
 * same helper, `scripts/sourcePackages.mjs`).
 */
const INSTALL_DIR = path.resolve(HERE, '..');
/**
 * What this bundle resolves from INSTALL_DIR: the shared pins plus brain-ui, a PEER of
 * `@builderforce/model-studio`. That package is compiled from `packages/model-studio/src`, which has
 * no install in CI, so its bare `@seanhogg/builderforce-brain-ui` import found nothing ("Rollup failed
 * to resolve import"). Its peers resolve from the host, as the package says; this is the host.
 */
export const WEBVIEW_PINNED_PACKAGES = [...PINNED_INSTALL_PACKAGES, '@seanhogg/builderforce-webcontainers-core', '@seanhogg/builderforce-brain-ui'];

/**
 * Supplies `virtual:bf-canvas-messages` — the web message catalogs trimmed to the
 * namespaces the canvas actually reads, for all five locales.
 *
 * Both halves are derived from source at build time: the catalogs are read from
 * `frontend/src/i18n/messages` (never a committed copy, so editor strings cannot
 * drift from web strings) and the namespace set is computed by walking the
 * canvas import closure (so a namespace added on the web needs no change here).
 */
function canvasMessages(): Plugin {
  const VIRTUAL = 'virtual:bf-canvas-messages';
  const RESOLVED = '\0' + VIRTUAL;
  const LOCALES = ['en', 'zh', 'es', 'fr', 'de'] as const;
  return {
    name: 'bf-canvas-messages',
    resolveId: (id) => (id === VIRTUAL ? RESOLVED : null),
    load(id) {
      if (id !== RESOLVED) return null;
      const { frontendSrc, entry } = canvasPaths(HERE);
      const namespaces = [...new Set([...collectCanvasNamespaces(entry, frontendSrc),
        ...collectCanvasNamespaces(path.join(frontendSrc, 'components/tools/CodeAuditVisualizer.tsx'), frontendSrc),
        // The Visualization panel's Knowledge view reads `knowledgeGraph.*` through this adapter.
        ...collectCanvasNamespaces(path.join(frontendSrc, 'lib/knowledge/labels.ts'), frontendSrc),
        // The chat's run delta card and panel read `runDelta.*` (PRD 41 §C11).
        ...collectCanvasNamespaces(path.join(HERE, 'src/chat/runDelta/useRunDeltaLabels.ts'), frontendSrc),
        // The Agent World shell's texts (`agentWorldShell.*`), read key by key.
        ...collectCanvasNamespaces(path.join(frontendSrc, 'lib/knowledge/useAgentWorldCopy.ts'), frontendSrc),
        // The Voice marketplace view (`voice.marketplace.*`) — the SAME component the web mounts.
        ...collectCanvasNamespaces(path.join(frontendSrc, 'components/voice/VoiceMarketplace.tsx'), frontendSrc),
        // The Model Studio screen (`screens/ModelStudioScreen.tsx`): the package's namespaces, its host slots, and this host's own copy.
        ...MODEL_STUDIO_NAMESPACES,
        ...collectCanvasNamespaces(path.join(frontendSrc, 'components/model-studio/useStudioHostKit.tsx'), frontendSrc),
        'modelStudioHost'])];
      const bundle: Record<string, Record<string, unknown>> = {};
      for (const locale of LOCALES) {
        const file = path.join(FRONTEND_SRC, `i18n/messages/${locale}.json`);
        // Rebuild when a catalog changes (matters for `--watch`).
        this.addWatchFile(file);
        const catalog = JSON.parse(fs.readFileSync(file, 'utf8')) as Record<string, unknown>;
        const trimmed: Record<string, unknown> = {};
        for (const namespace of namespaces) {
          if (catalog[namespace] !== undefined) trimmed[namespace] = catalog[namespace];
        }
        bundle[locale] = trimmed;
      }
      this.info(`trimmed catalogs to ${namespaces.length} namespaces`);
      return `export default ${JSON.stringify(bundle)};`;
    },
  };
}

/**
 * Keeps the ONNX runtime's `.wasm` OUT of the package.
 *
 * `onnxruntime-web` locates its runtime with `new URL('….wasm', import.meta.url)`,
 * which Vite turns into an emitted asset — ~21 MB, for on-device voice cloning,
 * in every VSIX download and every update. The canvas instead points the runtime
 * at the BuilderForce origin (`CanvasHost.wasmBaseUrl` → `setOrtWasmBase` via
 * `loadStudio()` in `studioLoader.ts`, applied by studio's `onnx-runtime-config`),
 * which is set before the runtime initialises, so the
 * emitted copy is never requested. Dropping it at `generateBundle` is what makes
 * that saving real.
 *
 * The ONE binary that does ship is `bfi_web_bg.wasm` (~3.5 MB) — the vendored WebGPU
 * engine (`@seanhogg/bfi-web`, PRD 34), which runs IN this webview and has no origin to
 * be fetched from instead. `pageEngines.ts` imports it with `?url`; it is kept by name.
 */
const SHIPPED_WASM = ['bfi_web_bg.wasm'];

function dropWasmAssets(): Plugin {
  return {
    name: 'bf-drop-wasm',
    generateBundle(_options, bundle) {
      for (const [fileName, chunk] of Object.entries(bundle)) {
        if (chunk.type !== 'asset' || !fileName.endsWith('.wasm')) continue;
        const names = [...(chunk.names ?? []), ...(chunk.originalFileNames ?? [])].map((name) => path.basename(name));
        if (names.some((name) => SHIPPED_WASM.includes(name))) continue;
        delete bundle[fileName];
      }
    },
  };
}

/**
 * The PEERS of `@builderforce/knowledge-graph-view` (PRD 38) — three, @react-three/fiber
 * and @react-three/drei. The package is source-only with no install of its own, so a bare
 * `three` from its files finds nothing by node resolution. They resolve exactly as the
 * frontend's own sources resolve them (the 3D world already bundles that copy), so there
 * is ONE three.js in the bundle; React is the `dedupe`d copy and memory the pinned one below. The 3D
 * scene stays a lazy chunk: the view imports it with `lazy(() => import(...))`.
 */
// `mermaid` is the same kind of peer for brain-ui's `/diagrams` entry (a linked package with no mermaid of its own).
const KNOWLEDGE_VIEW_PEERS = /^(three|mermaid|@react-three\/fiber|@react-three\/drei|@react-three\/rapier|troika-three-text)(\/.*)?$/;

function knowledgeViewPeers(): Plugin {
  const anchor = path.join(FRONTEND_SRC, 'middleware.ts'); // must EXIST: Vite resolves bare imports from an importer's dir only when the file is on disk
  return {
    name: 'bf-knowledge-view-peers',
    enforce: 'pre',
    async resolveId(source, importer) {
      if (!KNOWLEDGE_VIEW_PEERS.test(source) || !importer || importer === anchor) return null;
      return this.resolve(source, anchor, { skipSelf: true });
    },
  };
}

/**
 * The shell loads `index.js` and `index.css` by name (`renderBundleShell`). Rollup
 * de-duplicates a colliding name by COUNTING, silently — so when anything else
 * claims `index.js` the entry lands at `index2.js`/`index3.js` and the panel boots
 * whatever took the name, with no error anywhere. Fail the build instead.
 */
function entryKeepsShellNames(): Plugin {
  return {
    name: 'bf-entry-keeps-shell-names',
    generateBundle(_options, bundle) {
      const entries = Object.values(bundle).filter((file) => file.type === 'chunk' && file.isEntry);
      const names = entries.map((file) => file.fileName);
      if (names.length !== 1 || names[0] !== 'index.js') {
        this.error(`the webview entry must be emitted as index.js (the name the shell loads), got: ${names.join(', ') || 'none'}`);
      }
      const stray = Object.keys(bundle).filter((fileName) => /^index\d+\.(js|css)$/.test(fileName));
      if (stray.length) this.error(`another file collided with the shell's names and was renamed: ${stray.join(', ')}`);
    },
  };
}

/** The notices of what the page and its workers contain, written beside them. The engine's own ship in `out/bfi/`. */
const OUT_DIR = path.resolve(HERE, '../media/webview');
const notices = bundleNotices({
  product: "The BuilderForce extension's webview",
  workingDir: HERE,
  elsewhere: { '@seanhogg/bfi-web': 'out/bfi/THIRD_PARTY_NOTICES' },
});

/** Computed once: the id `define`d into the bundle is the id the build-inputs stamp vouches for. */
const WEBVIEW_BUILD_ID = computeBuildId(fileURLToPath(new URL('..', import.meta.url)));

export default defineConfig({
  // BUILD IDENTITY for the WEBVIEW HALF, stamped independently of the extension
  // host's. Both halves ship inside one `.vsix`, so in a released install they are
  // the same age — but nothing PROVED that, and a developer running `watch:webview`
  // refreshes `media/webview` while `out/extension.js` keeps the stamp from its last
  // build. Stamping both turns "are these the same build?" into a comparison instead
  // of an assumption: equal ids mean one artifact, different ids name the stale half.
  define: {
    __BF_WEBVIEW_BUILD_ID__: JSON.stringify(WEBVIEW_BUILD_ID),
    __BF_WEBVIEW_BUILT_AT__: JSON.stringify(new Date().toISOString()),
    // The frontend reads build-time config from `process.env`. Vite has no
    // `process`, so the values this closure touches are inlined here. The API base
    // is overridden at runtime by the host's `baseUrl` where it matters; this is the
    // fallback the module-level constants capture at import time.
    'process.env.NODE_ENV': JSON.stringify('production'),
    'process.env.NEXT_PUBLIC_APP_VERSION': JSON.stringify(webviewUiVersion),
    'process.env.NEXT_PUBLIC_BRAIN_VERSION': JSON.stringify(webviewBrainVersion),
    'process.env.NEXT_PUBLIC_RUNTIME_VERSION': JSON.stringify(webviewRuntimeVersion),
    'process.env.NEXT_PUBLIC_AUTH_API_URL': JSON.stringify(process.env.BF_API_URL || 'https://api.builderforce.ai'),
    'process.env.NEXT_PUBLIC_APP_URL': JSON.stringify('https://builderforce.ai'),
  },
  plugins: [react(), pinnedInstallVitePlugin(INSTALL_DIR, WEBVIEW_PINNED_PACKAGES), knowledgeViewPeers(), canvasMessages(), dropWasmAssets(), entryKeepsShellNames(), writeNotices(notices, path.join(OUT_DIR, NOTICES_FILE)), buildInputsStamp(WEBVIEW_BUILD_ID)],
  root: HERE,
  base: './',
  resolve: {
    alias: [
      { find: /^next-intl$/, replacement: path.join(HERE, 'src/shims/next-intl.ts') },
      { find: /^next\/navigation$/, replacement: path.join(HERE, 'src/shims/next-navigation.ts') },
      { find: /^next\/link$/, replacement: path.join(HERE, 'src/shims/next-link.tsx') },
      // The source-only shared packages — the canvas contract, the IDE scaffolds
      // and the workspace file contract among them. They ship no `dist`, so the
      // web resolves them through tsconfig `paths` and a bundler has to be told.
      // Derived from the manifests (`scripts/sourcePackages.mjs`) rather than
      // listed: this config compiles the frontend's whole import closure, so a
      // package listed for the web and forgotten here fails the release build.
      ...sourcePackageAliases(REPO_ROOT, { installDir: INSTALL_DIR }),
      // The frontend's own path alias, so its modules resolve unchanged.
      frontendSourceAlias(REPO_ROOT),
    ],
    // The canvas closure and this package both pull React in; two copies would
    // break hooks. Resolve to this package's single instance.
    // Memory and memory-engine are NOT deduped here: dedupe resolves from `root` and names only
    // what was remembered. `pinnedInstallVitePlugin` pins both, subpaths included, to INSTALL_DIR.
    dedupe: ['react', 'react-dom', '@xyflow/react'],
  },
  css: {
    // THE webview's PostCSS config — there is only one, and this is its name.
    //
    // This pointed at `postcss.canvas.config.js` until the chat and canvas bundles
    // merged. That merge left one config on disk (`postcss.config.js`, whose own
    // header records that the chat panel's narrower config was a strict subset and
    // so was deleted rather than merged) and this path still naming the file that
    // went with it. Vite does not fall back when `css.postcss` is an explicit path:
    // a missing one is an ENOENT that fails `build:webview` outright, so the
    // production webview build could not run at all.
    //
    // Naming the surviving file restores the Tailwind + autoprefixer pipeline the
    // board's styles depend on. Leaving it unset would have been worse than wrong:
    // Vite would then search upward and could silently find a different config,
    // purging every utility class in the compiled frontend components and shipping
    // an unstyled board — the same class of invisible failure `webviewAssets.test.ts`
    // exists to catch.
    postcss: path.join(HERE, 'postcss.config.js'),
  },
  // Every worker the bundle spawns is a module worker (`{ type: 'module' }`), and some
  // (the Mamba worker) code-split through dynamic imports, which Vite's default IIFE
  // worker output cannot hold.
  // Top-level `plugins` reach worker bundles only in dev, so the memory pin and the peers are listed again:
  // the model reader's worker (`packages/stage3d`) imports `three`, which that package does not install.
  worker: { format: 'es', plugins: () => [pinnedInstallVitePlugin(INSTALL_DIR, WEBVIEW_PINNED_PACKAGES), knowledgeViewPeers(), collectWorkerInputs(), collectInputs(notices.addMetafile)] },
  build: {
    outDir: OUT_DIR,
    // The webview runs in VS Code's own (current) Chromium, so nothing needs lowering to
    // Vite's default browser floor — and esbuild ≥0.28 refuses to lower some destructuring
    // (the Mamba worker's `const [a, b] = await …`) to it, failing the worker build.
    target: 'es2022',
    /**
     * ONE stylesheet.
     *
     * The HTML shell loads exactly one `<link>` (`renderWebviewHtml` → `index.css`),
     * which is all a webview needs — it reads from local disk, so there is nothing to
     * save by splitting. With splitting ON, every async chunk that carries CSS emits
     * its own file and Vite de-duplicates the names by counting: `index.css`,
     * `index2.css` … `index6.css`. The shell still loaded only the first, so whichever
     * styles landed in the others were simply never applied — which is how the chat
     * surface came out with an unstyled textarea and a vertically stacked composer.
     *
     * A single sheet also makes the cascade ORDER deterministic, which matters here:
     * the frontend's `globals.css`, the shared brain-ui stylesheet and this package's
     * own `index.css` all define overlapping ground, and "which file won" must not
     * depend on which chunk happened to load first.
     */
    cssCodeSplit: false,
    emptyOutDir: true,
    sourcemap: false,
    // 1.6 MB of canvas is expected; the warning is noise that hides real ones.
    chunkSizeWarningLimit: 4096,
    rollupOptions: {
      input: path.join(HERE, 'index.html'),
      output: {
        // Hashless names so the host can build stable `asWebviewUri`s. Dynamic
        // imports stay SPLIT: the Evermind engines, the voice studio, mermaid and
        // the 3D world are lazily loaded by features most sessions never open, and
        // inlining them would multiply the panel's start-up cost.
        entryFileNames: 'index.js',
        chunkFileNames: 'chunk-[name].js',
        // Only the ONE stylesheet takes the shell's name. Every other asset keeps its
        // own: a worker (`new Worker(new URL('./worker.js', import.meta.url))`) is an
        // ASSET, and under the old blanket `index.[ext]` the browser runtime's two
        // workers took `index.js` and `index2.js` and the real entry was pushed to
        // `index3.js` — the shell then booted a worker as the app. Assets are reached
        // through rewritten URLs, so their names only need to be distinct.
        assetFileNames: (asset) =>
          (asset.names ?? []).some((name) => name.endsWith('.css')) ? 'index.css' : 'asset-[name][extname]',
      },
    },
  },
});
