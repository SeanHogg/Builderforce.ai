import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: './knowledge',
  outputDir: './test-results/knowledge',
  workers: 1,
  retries: 0,
  timeout: 120_000,
  reporter: 'list',
  use: {
    browserName: 'chromium',
    launchOptions: {
      ...(process.env.BF_KG_BROWSER_PATH ? { executablePath: process.env.BF_KG_BROWSER_PATH } : {}),
    },
  },
});
