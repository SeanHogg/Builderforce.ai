import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'tsup';
import { libraryConfig } from '../scripts/tsup.base.mjs';
import { sourcePackageAliasMap } from '../scripts/sourcePackages.mjs';

const root = path.dirname(fileURLToPath(import.meta.url));
/** Source-only shared packages (`@builderforce/interaction-contract`, `write-outbox`), derived from their manifests. */
const sourceAliases = sourcePackageAliasMap(path.resolve(root, '..'));
const pkg = JSON.parse(readFileSync(path.join(root, 'package.json'), 'utf8')) as { version: string };

/** `@builderforce/*` are source-only: bundled into every output, never left as imports. */
const bundleSourcePackages = {
  noExternal: [/^@builderforce\//],
  esbuildOptions(options: { alias?: Record<string, string> }) {
    options.alias = { ...(options.alias ?? {}), ...sourceAliases };
  },
};

/** The `<script>` snippet for one subpath: `dist/<entryName>.global.js`, assigning `globalName` on `window`. */
function snippet(entryName: string, entryFile: string, globalName: string) {
  return {
    entry: { [entryName]: entryFile },
    format: ['iife' as const],
    globalName,
    sourcemap: true,
    dts: false,
    clean: false,
    outDir: 'dist',
    platform: 'browser' as const,
    outExtension() {
      return { js: '.global.js' };
    },
    ...bundleSourcePackages,
  };
}

/** IIFE entries published to cdn.builderforce.ai — laid out and hashed by scripts/emit-assets.mjs. */
function cdnIife(entryName: string, entryFile: string, globalName: string) {
  return {
    entry: { [entryName]: entryFile },
    format: ['iife' as const],
    globalName,
    minify: true,
    sourcemap: false,
    dts: false,
    clean: false,
    outDir: 'dist',
    platform: 'browser' as const,
    define: { __BF_RECORDER_VERSION__: JSON.stringify(pkg.version) },
    outExtension() {
      return { js: '.js' };
    },
    ...bundleSourcePackages,
  };
}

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
