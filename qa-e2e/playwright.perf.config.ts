/**
 * In-browser performance harness (roadmap item 30): real Chromium, the real page engines,
 * the WebContainers runtime and the knowledge memory.
 *
 *   pnpm perf                      # everything
 *   pnpm perf tests/perf/knowledge.spec.ts
 *   pnpm perf:unit                 # the pure helpers only (no browser)
 *
 * No `global-setup.ts`: the harness pages are served by the harness's own loopback
 * server (tests/perf/lib/moduleServer.ts), so there is no Builderforce session to mint.
 * Like `playwright.knowledge.config.ts` it is serial and needs no stored state.
 *
 * Browser: Chromium with WebGPU enabled. A GPU-less machine reports every WebGPU engine
 * as `skipped: <reason>`; point at a real Chrome with BF_PERF_BROWSER_PATH (or
 * BF_PERF_CHANNEL=chrome) for hardware WebGPU and, where the build has it, the Prompt API.
 * Extra Chromium flags: BF_PERF_CHROME_FLAGS="--flag-a --flag-b".
 */
import { defineConfig } from '@playwright/test';

// ONE id per invocation: set before workers spawn, so every spec writes to the same run.
process.env.BF_PERF_RUN ??= new Date().toISOString().replace(/[:.]/g, '-');

const extraFlags = (process.env.BF_PERF_CHROME_FLAGS ?? '').split(/\s+/).filter(Boolean);

export default defineConfig({
  testDir: './tests/perf',
  testMatch: '**/*.spec.ts',
  outputDir: './test-results/perf',
  globalTeardown: './tests/perf/lib/globalTeardown.ts',
  workers: 1,
  fullyParallel: false,
  retries: 0,
  // A cold model download plus several warm loads of a ~1B model, per engine.
  timeout: 60 * 60_000,
  reporter: [['list']],
  use: {
    browserName: 'chromium',
    headless: process.env.BF_PERF_HEADED !== '1',
    ...(process.env.BF_PERF_CHANNEL ? { channel: process.env.BF_PERF_CHANNEL } : {}),
    launchOptions: {
      ...(process.env.BF_PERF_BROWSER_PATH ? { executablePath: process.env.BF_PERF_BROWSER_PATH } : {}),
      args: [
        '--enable-unsafe-webgpu', '--enable-features=Vulkan', '--ignore-gpu-blocklist',
        // The local relay (BF_PERF_LOCAL_RELAY=1) is https with a throwaway loopback CA.
        ...(process.env.BF_PERF_LOCAL_RELAY === '1' ? ['--ignore-certificate-errors'] : []),
        ...extraFlags,
      ],
    },
    trace: 'off',
    screenshot: 'off',
    video: 'off',
  },
});
