/**
 * The machine the numbers came from, read inside the page that measured them. The numbers
 * are machine-specific; this record is what makes a result file interpretable.
 */
import type { Browser, Page } from '@playwright/test';
import type { Environment, GpuInfo } from './result';

interface AdapterLike {
  info?: Record<string, string>;
  requestAdapterInfo?: () => Promise<Record<string, string>>;
}

export async function collectEnvironment(page: Page, browser: Browser, runs: { runs: number; coldRuns: number }): Promise<Environment> {
  const fromPage = await page.evaluate(async () => {
    // Omit the DOM lib's own `gpu`: older Chromium builds still expose only `requestAdapterInfo()`.
    const nav = navigator as Omit<Navigator, 'gpu'> & { deviceMemory?: number; gpu?: { requestAdapter(): Promise<AdapterLike | null> } };
    let gpu: { available: boolean; vendor?: string; architecture?: string; device?: string; description?: string; reason?: string };
    if (!nav.gpu) {
      gpu = { available: false, reason: 'navigator.gpu is not exposed (WebGPU off in this browser build or flags)' };
    } else {
      try {
        const adapter = await nav.gpu.requestAdapter();
        if (!adapter) {
          gpu = { available: false, reason: 'navigator.gpu.requestAdapter() returned no adapter' };
        } else {
          const info = adapter.info ?? (await adapter.requestAdapterInfo?.()) ?? {};
          gpu = { available: true, vendor: info.vendor, architecture: info.architecture, device: info.device, description: info.description };
        }
      } catch (error) {
        gpu = { available: false, reason: `requestAdapter failed: ${error instanceof Error ? error.message : String(error)}` };
      }
    }
    return {
      userAgent: nav.userAgent,
      platform: nav.platform,
      deviceMemory: nav.deviceMemory ?? null,
      hardwareConcurrency: nav.hardwareConcurrency,
      gpu,
    };
  });
  return { ...fromPage, gpu: fromPage.gpu as GpuInfo, browserVersion: browser.version(), runs: runs.runs, coldRuns: runs.coldRuns };
}
