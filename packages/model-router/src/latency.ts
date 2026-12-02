/**
 * THE measured per-model latency store for `@builderforce/model-router` — the one
 * place failover ranking reads (`latencySnapshot`) and hosts write (`recordLatency`).
 * Fix #8 (LATENCY-AWARE FAILOVER): a small turn must not fail over to a model many
 * times slower than the primary while the primary is still serving, so the ordering
 * needs real per-model turn durations, not just tiers and prices.
 *
 * The sample type, window, median and the pure record step are OWNED by
 * `@builderforce/run-policy` (`latencyGuard.ts`) and imported here — this module only
 * holds the mutable routing store on top of them, so a host can seed it straight from
 * its run state. The ranking only ever reads what it is handed.
 */

import {
  LATENCY_SAMPLE_WINDOW,
  p50,
  recordLatency as recordSample,
  type LatencySamples,
} from '@builderforce/run-policy';

export { LATENCY_SAMPLE_WINDOW, p50, type LatencySamples };

let store: LatencySamples = {};

/** Record one measured turn duration for `model` (bounded to the sample window). Ignores empty models and non-finite/negative durations. */
export function recordLatency(model: string, durationMs: number): void {
  store = recordSample(store, model, durationMs);
}

/** The recorded samples, keyed by resolved model name. Read-side of the store; never mutate the result. */
export function latencySnapshot(): LatencySamples {
  return store;
}

/** Forget every recorded sample — test and host-lifecycle reset. */
export function clearLatency(): void {
  store = {};
}
