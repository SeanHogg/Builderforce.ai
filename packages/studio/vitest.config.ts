import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';
import { sourcePackageAliases } from '../../scripts/sourcePackages.mjs';

// The source-only packages (@builderforce/format-bytes and the rest), aliased from the registry as every host's are.
const alias = sourcePackageAliases(path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..'));

/**
 * Two projects, because two kinds of code live here:
 *  - `engine`: the headless engine and the `/voice` client — plain node.
 *  - `react`: the `/react` components touch canvas / ImageBitmap APIs, so they
 *    run under jsdom. `src/react/test/setup.ts` polyfills the browser globals
 *    jsdom lacks (createImageBitmap, URL.createObjectURL).
 */
export default defineConfig({
  test: {
    projects: [
      {
        resolve: { dedupe: ['@seanhogg/builderforce-memory'], alias },
        test: {
          name: 'engine',
          environment: 'node',
          include: ['src/**/*.test.ts'],
          // Tests re-import the engine graph per case (`vi.resetModules()` + dynamic
          // imports); cold transforms while the `react` project runs in parallel
          // exceed the 5s default.
          testTimeout: 30_000,
          hookTimeout: 30_000,
        },
      },
      {
        // `@builderforce/local-inference` is a `link:`ed source package with no installed
        // node_modules in the studio-only CI job; its bare `@seanhogg/builderforce-memory/*`
        // imports must resolve from studio's own node_modules (one copy).
        resolve: { dedupe: ['@seanhogg/builderforce-memory'], alias },
        test: {
          name: 'react',
          environment: 'jsdom',
          globals: true,
          include: ['src/react/**/*.test.tsx'],
          setupFiles: ['./src/react/test/setup.ts'],
        },
      },
    ],
  },
});
