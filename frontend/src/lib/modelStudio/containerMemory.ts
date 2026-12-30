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
  const probe: PerformanceMemoryLike = {
    measureUserAgentSpecificMemory: perf.measureUserAgentSpecificMemory.bind(perf),
  };
  const sampler = createUsageSampler({ perf: probe });
  sampler.report();
  return {
    // The Runtime limits probes to one in flight and one start per 30 seconds.
    sample: () => sampler.report(),
    attach(report: ContainerReport) {
      // Read the completed samples without requesting a collection after the last epoch.
      delete probe.measureUserAgentSpecificMemory;
      const sample = sampler.report().sampledPeakAgentBytes;
      if (sample !== undefined && Number.isSafeInteger(sample) && sample > (report.sampledPeakAgentBytes ?? 0)) {
        report.sampledPeakAgentBytes = sample;
      }
    },
  };
}
