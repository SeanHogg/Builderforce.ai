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
