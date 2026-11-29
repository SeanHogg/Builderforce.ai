/**
 * CDP `Performance.getMetrics` heap sampling around a measured action. The JS heap is the
 * PAGE's (main thread): `bfi` runs in a Web Worker and WebLLM's weights live in GPU
 * memory, so neither is counted here. The result says so (`HEAP_SCOPE`).
 */
import type { CDPSession, Page } from '@playwright/test';

export const HEAP_SCOPE = 'page main-thread JS heap (CDP JSHeapUsedSize); excludes workers and GPU memory';

export interface HeapSampler {
  /** Stop sampling; the peak JSHeapUsedSize seen, in bytes. */
  stop(): Promise<number>;
}

async function heapUsed(session: CDPSession): Promise<number> {
  const { metrics } = await session.send('Performance.getMetrics');
  return metrics.find((metric) => metric.name === 'JSHeapUsedSize')?.value ?? 0;
}

export async function startHeapSampler(page: Page, intervalMs = 200): Promise<HeapSampler> {
  const session = await page.context().newCDPSession(page);
  await session.send('Performance.enable');
  let peak = await heapUsed(session);
  let stopped = false;
  let inFlight: Promise<void> = Promise.resolve();
  const timer = setInterval(() => {
    if (stopped) return;
    inFlight = inFlight
      .then(async () => {
        if (!stopped) peak = Math.max(peak, await heapUsed(session));
      })
      .catch(() => undefined);
  }, intervalMs);
  return {
    async stop() {
      stopped = true;
      clearInterval(timer);
      await inFlight;
      const final = await heapUsed(session).catch(() => 0);
      await session.detach().catch(() => undefined);
      return Math.max(peak, final);
    },
  };
}
