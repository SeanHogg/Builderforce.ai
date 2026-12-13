import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'tsup';
import { libraryConfig, REACT_EXTERNALS } from '../../scripts/tsup.base.mjs';
import { sourcePackageAliasMap } from '../../scripts/sourcePackages.mjs';

const root = path.dirname(fileURLToPath(import.meta.url));

/** The source-only packages, derived from their manifests: bundled into this build, resolved from anywhere. */
const sourceAliases = sourcePackageAliasMap(path.resolve(root, '../..'));

export default defineConfig(libraryConfig({
  // `diagrams` is a SECOND entry: the mermaid / chart / chart3d renderers. Kept off the main entry so
  // mermaid and three are never reachable from a bundle that does not ask for them.
  entry: { index: 'src/index.ts', diagrams: 'src/diagrams/index.ts' },
  // React + the markdown libs + the brain core are provided by the consumer
  // (deduped with the host app / webview) — never bundled into this UI package.
  external: [
    ...REACT_EXTERNALS,
    'react-markdown',
    'remark-gfm',
    'mermaid',
    'three',
    '@seanhogg/builderforce-brain-embedded',
  ],
  // The `diagrams` entry re-exports the chart-spec parsers from the source-only `@builderforce/agent-loop`:
  // inline them into the declarations so the published surface is self-contained.
  dts: { resolve: [/^@builderforce\//] },
  extra: {
    esbuildOptions(options: { alias?: Record<string, string> }) {
      options.alias = { ...(options.alias ?? {}), ...sourceAliases };
    },
  },
}));
