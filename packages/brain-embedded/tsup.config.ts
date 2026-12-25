import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'tsup';
import { libraryConfig, REACT_EXTERNALS } from '../../scripts/tsup.base.mjs';
import { sourcePackageAliasMap } from '../../scripts/sourcePackages.mjs';
import { readTsconfig } from '../../scripts/lib/tsconfigPaths.mjs';

const root = path.dirname(fileURLToPath(import.meta.url));
/**
 * This package's own `tsconfig` `paths`, absolute. `dts.compilerOptions` below REPLACES
 * the tsconfig's `paths` (tsup merges compilerOptions shallowly), so without this the
 * declaration program lost the npm subpaths the source-only packages import
 * (`@seanhogg/builderforce-memory/stats` from `packages/prefetch`, which has no install)
 * and the dts build failed with TS2307 in CI. Spread from the ONE list, never re-typed.
 */
const tsconfigPaths = Object.fromEntries(
  Object.entries(readTsconfig(path.join(root, 'tsconfig.json')).compilerOptions.paths ?? {}).map(
    ([specifier, targets]) => [specifier, (targets as string[]).map((target) => path.resolve(root, target))],
  ),
);
/**
 * The source-only packages, derived from their manifests. esbuild resolves a bare
 * import from the REAL path of the importing file, so a linked package that itself
 * imports another (`@builderforce/run-policy` → `@builderforce/agent-stall`) is looked
 * up under `packages/run-policy`, which has no install. Aliasing the whole set
 * resolves every edge from anywhere — the JS bundle and the declaration program alike.
 */
const sourceAliases = sourcePackageAliasMap(path.resolve(root, '../..'));

/**
 * This dist is loaded by browsers, but esbuild resolves a package's `#` imports with the `node` condition. agent-tools'
 * `#performance-parser` is tree-sitter over Node builtins there, so this build names its Node-free half.
 */
const browserAliases = { '#performance-parser': path.resolve(root, '../agent-tools/src/no-performance-parser.ts') };

// @seanhogg/bfi-web is a built package (not source-only) with types in its root.
// It's not picked up by sourcePackageAliasMap, so add it manually for the dts build.
const bfiWebPath = path.resolve(root, '../bfi-web');

export default defineConfig(libraryConfig({
  // `chatError` is a SECOND entry, not just a re-export off the root: it is pure
  // TypeScript with no React, so a non-React host (the VS Code extension process,
  // which renders chat errors in its own native surfaces) can share the ONE
  // error classifier without bundling React and the whole hook layer with it.
  //
  // `bfi` is a THIRD entry for the same kind of reason: it is the loader of the vendored
  // `@seanhogg/bfi-web` (PRD 34), which is not published. Kept off the root so an embed
  // that never links the wasm package never meets its specifier.
  //
  // `pendingWords` is a FOURTH, for a host that only NAMES whose unsaved words the device may keep (the web's auth
  // context, Rovr's composition root): importing the root there pulled the whole Brain core into the auth chunk. The ESM
  // output is code-split, so this entry and the root share ONE `pendingWords` module (one owner, one journal) - both
  // hosts that use it are ESM bundles.
  //
  // `runFindings` is a FIFTH (PRD 46): the pure run-findings detectors the VS Code extension host runs over a chat's
  // journal for the Visualizer's Agent-runs drawer. No React, so the host reads them without the hook layer.
  //
  // `composerCommands` is a SIXTH (PRD 31 §W11): the composer command registry, its deterministic parser and the `/help`
  // model. The VS Code extension HOST parses and runs `/help`, `/starter-kit`, `/manifest init` and `/launch` itself, so
  // it reads them without React.
  entry: { index: 'src/index.ts', chatError: 'src/chatError.ts', bfi: 'src/pageEngines/bfiLoader.ts', pendingWords: 'src/pendingWords.ts', runFindings: 'src/runFindings/index.ts', composerCommands: 'src/composerCommands/index.ts' },
  // `resolve`, not a bare `true`. The JS bundles already inline
  // `@builderforce/agent-stall` (it is a devDependency, so tsup does not treat it
  // as external) — but `dts: true` left the DECLARATIONS re-exporting the bare
  // specifier, and that package ships no `dist`, is not a runtime dependency, and
  // is wired by `link:`, so nothing a consumer installs can resolve it. Six
  // exports arrived typeless in the published package and `skipLibCheck` kept it
  // quiet. Anything under `@builderforce/` is source-only by construction, so the
  // pattern covers the next one too. `@seanhogg/builderforce-local-inference` is linked the
  // same way and bundled into the JS, so its declarations are inlined too.
  //
  // `rootDir` is widened for the declaration program only: resolving the packages
  // pulls their `src` into it, and the package's own `rootDir: "src"` rejects that
  // with TS6059. The declaration build emits nothing through this program — tsup
  // rolls the types up itself — so the wider root costs nothing and the app's own
  // `tsc --noEmit` keeps the narrow one. It is the repo root because the `paths`
  // below point at `packages/*/src`, outside this package.
  dts: {
    resolve: [/^@builderforce\//, /^@seanhogg\/builderforce-local-inference(\/model-store)?$/, /^@seanhogg\/builderforce-mcp$/, /^@seanhogg\/bfi-web$/, /^@seanhogg\/builderforce-memory/, /^@seanhogg\/builderforce-memory-engine/],
    compilerOptions: {
      rootDir: '../..',
      paths: {
        ...tsconfigPaths,
        ...Object.fromEntries(Object.entries(sourceAliases).map(([specifier, entry]) => [specifier, [entry]])),
        '@seanhogg/bfi-web': [bfiWebPath],
      },
    },
  },
  // `@seanhogg/bfi-web` is a `link:` devDependency, which tsup would otherwise INLINE —
  // 50 KB of glue whose `new URL('bfi_web_bg.wasm', import.meta.url)` would then point
  // beside this dist. External, like `@mlc-ai/web-llm`, so each host's bundler resolves
  // it from its own link and emits the binary itself.
  //
  // `@seanhogg/builderforce-memory` and `@seanhogg/builderforce-memory-engine` are
  // published packages with their own dist. They must be external so the consumer's
  // bundler (the VS Code extension's esbuild) resolves them from its own node_modules.
  external: [...REACT_EXTERNALS, '@seanhogg/bfi-web', '@seanhogg/builderforce-memory', '@seanhogg/builderforce-memory-engine'],
  extra: {
    esbuildOptions(options: { alias?: Record<string, string> }) {
      options.alias = { ...(options.alias ?? {}), ...sourceAliases, ...browserAliases };
    },
  },
}));