/**
 * The harness's knobs, read from the environment in ONE place.
 *
 *   BF_PERF_RUNS               measured runs per metric, the median is reported (default 3)
 *   BF_PERF_COLD_RUNS          cold-cache download runs per model (default 1: a download is large)
 *   BF_PERF_MODELS_PER_ENGINE  models measured per engine (default 1)
 *   BF_PERF_MODELS             comma-separated `local/<runtime>/<model>` refs, overriding the pick
 *   BF_PERF_RELAY_URL          the WebContainers preview relay (default https://preview.builderforce.ai/__bfwc/relay.html)
 *   BF_PERF_LOCAL_RELAY=1      serve the relay locally (the deployed one only lets builderforce.ai frame it); overrides BF_PERF_RELAY_URL
 *   BF_PERF_RELAY_DIST         the built webcontainers dist to serve (default: the frontend's installed package)
 *   BF_PERF_SIZES             knowledge chunk counts, comma-separated (default 1000,10000)
 */

export interface PerfConfig {
  runs: number;
  coldRuns: number;
  modelsPerEngine: number;
  pinnedModels: string[];
  relayUrl: string;
  knowledgeSizes: number[];
}

export function parsePositiveInt(raw: string | undefined, fallback: number): number {
  if (raw === undefined || raw.trim() === '') return fallback;
  const value = Number(raw);
  if (!Number.isInteger(value) || value < 1) throw new Error(`Expected a positive integer, got "${raw}"`);
  return value;
}

export const parseList = (raw: string | undefined): string[] =>
  (raw ?? '').split(',').map((part) => part.trim()).filter(Boolean);

export const DEFAULT_RELAY_URL = 'https://preview.builderforce.ai/__bfwc/relay.html';

export function perfConfig(env: NodeJS.ProcessEnv = process.env): PerfConfig {
  const sizes = parseList(env.BF_PERF_SIZES).map((size) => parsePositiveInt(size, 0));
  return {
    runs: parsePositiveInt(env.BF_PERF_RUNS, 3),
    coldRuns: parsePositiveInt(env.BF_PERF_COLD_RUNS, 1),
    modelsPerEngine: parsePositiveInt(env.BF_PERF_MODELS_PER_ENGINE, 1),
    pinnedModels: parseList(env.BF_PERF_MODELS),
    relayUrl: env.BF_PERF_RELAY_URL || DEFAULT_RELAY_URL,
    knowledgeSizes: sizes.length > 0 ? sizes : [1_000, 10_000],
  };
}
