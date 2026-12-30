import { createUsageSampler, type PerformanceMemoryLike } from '@seanhogg/builderforce-webcontainers-core';
import type { ContainerReport } from '@builderforce/model-studio';

/**
 * Chromium measures dedicated workers from the owning window. Other hosts may
 * expose the probe in the worker. Keep the largest completed whole-agent
 * reading in diagnostics only. Never wait for garbage collection or attribute
 * the page and unrelated workers to an individual model.
 */
export function startTrainingMemory() {
  const perf = globalThis.performance as PerformanceMemoryLike | undefined;
  if (!globalThis.crossOriginIsolated || typeof perf?.measureUserAgentSpecificMemory !== 'function') return;
  const sampler = createUsageSampler({ perf });
  sampler.report();
  const timer = setInterval(() => sampler.report(), 30_000);
  return {
    stop: () => clearInterval(timer),
    attach(report: ContainerReport) {
      const sample = sampler.report().sampledPeakAgentBytes;
      if (sample !== undefined && Number.isSafeInteger(sample) && sample > (report.sampledPeakAgentBytes ?? 0)) {
        report.sampledPeakAgentBytes = sample;
      }
    },
  };
}
