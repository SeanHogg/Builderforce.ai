import { defineConfig } from 'vitest/config';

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
