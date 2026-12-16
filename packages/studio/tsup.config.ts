import { defineConfig } from 'tsup';
import { copyFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { libraryConfig, REACT_EXTERNALS } from '../../scripts/tsup.base.mjs';
import { sourcePackageAliasMap } from '../../scripts/sourcePackages.mjs';

const sourceAliases = sourcePackageAliasMap(resolve(dirname(fileURLToPath(import.meta.url)), '../..'));

export default defineConfig(libraryConfig({
  entry: {
    index: 'src/index.ts',
    capabilities: 'src/engine/device-router.ts',
    // `/voice` imports the engine type-only (guarded by a regression test), so it
    // bundles to a tiny entry that never loads onnxruntime-web / transformers.
    voice: 'src/voice/index.ts',
    // `/react` shares the engine chunks with the root entry via splitting.
    react: 'src/react/index.ts',
  },
  external: [
    ...REACT_EXTERNALS,
    'onnxruntime-web',
    '@huggingface/transformers',
    '@seanhogg/builderforce-memory-engine',
    '@seanhogg/builderforce-sdk',
    // @webdit/runtime imports web-llm (optional peer of webdit, never of studio);
    // the consumer provides it if they use it, so it is not bundled.
    '@mlc-ai/web-llm',
  ],
  // @seanhogg/builderforce-webcontainers is ESM-only, so the CJS build cannot
  // require() it. Studio imports only its pure `./ml` subpath (weight cache,
  // residency, prefetch), which tree-shakes to a few KB: BUNDLED into both
  // formats, and the package is a devDependency so consumers never install
  // the dev runtime (esbuild-wasm) just to run the studio.
  // @webdit/* is private (never published), so it is BUNDLED into dist rather than
  // listed as a runtime dependency. Its own third-party imports (onnxruntime-web,
  // @huggingface/transformers) stay external above and are studio peers.
  // The lazy `import('@webdit/runtime')` in webdit-engine.ts stays a code-split
  // boundary (via src/engine/webdit-runtime.ts, named re-exports only so the
  // Node-only loader is tree-shaken out): splitting emits it as its own chunk in
  // dist for both ESM and CJS, so consumers that only pick lcm-diffusion models
  // never load the ORT/tensor-runner tree.
  //
  // @builderforce/voice-provenance is source-only and private too: bundled the
  // same way, so the engine marks every clip it synthesizes without consumers
  // installing anything (it is a `link:` devDependency, resolved by `paths`).
  //
  // @seanhogg/builderforce-local-inference is linked the same way (a `link:` devDependency
  // resolved by `paths`) and bundled: the weight store and memory-fit check import it.
  // Its own source-only dependency (@builderforce/model-catalog) is bundled with it.
  //
  // Every other `@builderforce/*` package is source-only too (@builderforce/format-bytes, the one
  // byte rule): it is not a dependency at all, so esbuild finds it through the alias map derived
  // from the registry (as brain-embedded does) and the declarations inline it.
  dts: { resolve: [/^@webdit\//, /^@builderforce\//, /^@seanhogg\/builderforce-local-inference(\/model-store)?$/] },
  extra: {
    noExternal: [/^@webdit\//, /^@builderforce\//, /^@seanhogg\/builderforce-webcontainers/, /^@seanhogg\/builderforce-local-inference(\/model-store)?$/],
    esbuildOptions(options: { alias?: Record<string, string> }) {
      options.alias = { ...(options.alias ?? {}), ...sourceAliases };
    },
    splitting: true,
    // `@seanhogg/builderforce-studio/styles.css` — the /react components' stylesheet.
    onSuccess: async () => {
      copyFileSync(resolve('src/react/styles.css'), resolve('dist/styles.css'));
    },
  },
}));
