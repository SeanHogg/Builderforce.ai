/**
 * A heap sampler for a measured run (the packaged-VSIX perf gate, `test-integration/perfBaseline.scenario.ts`): reads
 * `process.memoryUsage().heapUsed` on an interval and keeps the peak and the latest reading. The read and the timer are seams,
 * so a unit test drives it without real time. (The always-on host heap line is `hostHeapLine.ts`; this one is the gate's, started
 * and stopped around one scenario.)
 */

export interface HeapPeakSamplerDeps {
  read?: () => number;
  setTimer?: (tick: () => void, ms: number) => unknown;
  clearTimer?: (handle: unknown) => void;
}

export interface HeapPeakSampler {
  /** Reads once now and folds it into the peak (a scenario step calls it at its boundaries). */
  sample(): number;
  /** The largest heapUsed seen, in bytes (0 before any sample). */
  peakBytes(): number;
  /** The latest heapUsed read, in bytes (0 before any sample). */
  lastBytes(): number;
  stop(): void;
}

const smallest = (values: readonly number[]): number => values.reduce((least, value) => Math.min(least, value), Number.POSITIVE_INFINITY);

/**
 * Heap growth over an idle settle, robust against uncollected garbage: the lowest reading of the last `window` samples minus the
 * lowest of the first `window` (a run shorter than two windows compares its last reading with its first).
 */
export function idleGrowthBytes(samples: readonly number[], window = 20): number {
  if (samples.length < 2 * window) return Math.max(0, (samples.at(-1) ?? 0) - (samples[0] ?? 0));
  return Math.max(0, smallest(samples.slice(-window)) - smallest(samples.slice(0, window)));
}

export function startHeapPeakSampler(intervalMs: number, deps: HeapPeakSamplerDeps = {}): HeapPeakSampler {
  const read = deps.read ?? ((): number => process.memoryUsage().heapUsed);
  const setTimer = deps.setTimer ?? ((tick: () => void, ms: number): unknown => setInterval(tick, ms));
  const clearTimer = deps.clearTimer ?? ((handle: unknown): void => clearInterval(handle as ReturnType<typeof setInterval>));
  let peak = 0;
  let last = 0;
  const sample = (): number => {
    last = read();
    if (last > peak) peak = last;
    return last;
  };
  sample();
  const handle = setTimer(sample, intervalMs);
  return { sample, peakBytes: () => peak, lastBytes: () => last, stop: () => clearTimer(handle) };
}
