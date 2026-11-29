import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'tsup';
import { libraryConfig } from '../../scripts/tsup.base.mjs';
import { sourcePackageAliasMap } from '../../scripts/sourcePackages.mjs';

const root = path.dirname(fileURLToPath(import.meta.url));
/** The source-only siblings, derived from their manifests (`@builderforce/model-catalog`). */
const sourceAliases = sourcePackageAliasMap(path.resolve(root, '..', '..'));

/**
 * `dts.resolve` is what makes the PUBLISHED types self-contained. `@builderforce/model-catalog`
 * is private and source-only, and `src/catalogView.ts` names its `CatalogView` / `ModelResidency`
 * in this package's public surface; a plain `tsc` declaration emit would leave
 * `import type … from '@builderforce/model-catalog'` in `dist`, which no consumer can resolve
 * (and `skipLibCheck` would turn into `any`). Resolving anything under `@builderforce/` rolls
 * those declarations INTO `dist/index.d.ts`, exactly as the JS bundle inlines the same code.
 * `rootDir` is widened for the declaration program only, because the resolved packages live
 * outside this package's `src`.
 */
export default defineConfig(
  libraryConfig({
    entry: { index: 'src/index.ts', 'model-store': 'src/modelStore/index.ts' },
    dts: {
      resolve: [/^@builderforce\//],
      compilerOptions: {
        rootDir: '../..',
        paths: Object.fromEntries(Object.entries(sourceAliases).map(([specifier, entry]) => [specifier, [entry]])),
      },
    },
    extra: {
      esbuildOptions(options: { alias?: Record<string, string> }) {
        options.alias = { ...(options.alias ?? {}), ...sourceAliases };
      },
    },
  }),
);
