import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'tsup';
import { libraryConfig } from '../../scripts/tsup.base.mjs';
import { sourcePackageAliasMap } from '../../scripts/sourcePackages.mjs';
import { LICENSE_BANNER, THIRD_PARTY_BUNDLES } from './scripts/license-banner.mjs';
import { thirdPartyNotices } from './scripts/third-party-plugin.mjs';

const root = path.dirname(fileURLToPath(import.meta.url));
/** Source-only shared packages (`@builderforce/interaction-contract`, `write-outbox`), derived from their manifests. */
const sourceAliases = sourcePackageAliasMap(path.resolve(root, '../..'));
const pkg = JSON.parse(readFileSync(path.join(root, 'package.json'), 'utf8')) as { version: string };

/** `@builderforce/*` are source-only: bundled into every output, never left as imports. */
const bundleSourcePackages = {
  noExternal: [/^@builderforce\//],
  esbuildOptions(options: { alias?: Record<string, string> }) {
    options.alias = { ...(options.alias ?? {}), ...sourceAliases };
  },
};

interface IifeOptions {
  entryName: string;
  entryFile: string;
  globalName: string;
  /** Output extension: `.global.js` for unpkg/jsdelivr snippets, `.js` for the CDN files. */
  ext: '.global.js' | '.js';
  minify?: boolean;
  sourcemap: boolean;
  define?: Record<string, string>;
}

/** One browser IIFE bundle: `dist/<entryName><ext>`, assigning `globalName` on `window`. */
function iife({ entryName, entryFile, globalName, ext, minify, sourcemap, define }: IifeOptions) {
  return {
    entry: { [entryName]: entryFile },
    format: ['iife' as const],
    globalName,
    ...(minify ? { minify } : {}),
    sourcemap,
    dts: false,
    clean: false,
    outDir: 'dist',
    platform: 'browser' as const,
    banner: { js: LICENSE_BANNER },
    // Fails the build when what esbuild bundled is not what THIRD_PARTY_NOTICES says, and names that file in the
    // banner of the bundles that contain third-party code.
    esbuildPlugins: [thirdPartyNotices({ root, entryName, declared: THIRD_PARTY_BUNDLES.includes(entryName) })],
    ...(define ? { define } : {}),
    outExtension() {
      return { js: ext };
    },
    ...bundleSourcePackages,
  };
}

/** The `<script>` snippet for one subpath: `dist/<entryName>.global.js`. */
const snippet = (entryName: string, entryFile: string, globalName: string) =>
  iife({ entryName, entryFile, globalName, ext: '.global.js', sourcemap: true });

/** IIFE entries published to cdn.builderforce.ai — laid out and hashed by scripts/emit-assets.mjs. */
const cdnIife = (entryName: string, entryFile: string, globalName: string) =>
  iife({
    entryName,
    entryFile,
    globalName,
    ext: '.js',
    minify: true,
    sourcemap: false,
    define: { __BF_RECORDER_VERSION__: JSON.stringify(pkg.version) },
  });

export default defineConfig([
  // npm: esm + cjs + d.ts per subpath. `index` is types only, so it never reaches rrweb.
  {
    ...libraryConfig({
      entry: {
        index: 'src/index.ts',
        errors: 'src/errors/index.ts',
        server: 'src/errors/server.ts',
        replay: 'src/replay/index.ts',
        feedback: 'src/feedback/index.ts',
      },
    }),
    ...bundleSourcePackages,
    esbuildPlugins: [thirdPartyNotices({ root, entryName: 'npm esm/cjs', declared: false })],
  },
  // `<script>` snippets for unpkg / jsdelivr: dist/errors.global.js, replay.global.js, feedback.global.js.
  snippet('errors', 'src/errors/index.ts', 'BuilderforceQuality'),
  snippet('replay', 'src/replay/index.ts', 'BuilderforceReplay'),
  snippet('feedback', 'src/feedback/index.ts', 'BuilderforceFeedback'),
  cdnIife('loader', 'src/replay/loader.ts', 'BuilderforceReplayLoader'),
  cdnIife('recorder', 'src/replay/recorder.ts', 'BuilderforceReplayRecorder'),
  cdnIife('embed', 'src/replay/embed.ts', 'BuilderforceEmbed'),
  cdnIife('player', 'src/replay/player.ts', 'BuilderforceReplayPlayer'),
  cdnIife('pagekit', 'src/replay/pageKit.ts', 'BuilderforcePageKit'),
]);
