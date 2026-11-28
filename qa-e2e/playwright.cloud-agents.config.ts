import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: './tests',
  testMatch: '**/cloud-agents.spec.ts',
  workers: 1,
  retries: 0,
  timeout: 12 * 60_000,
  reporter: 'list',
});
