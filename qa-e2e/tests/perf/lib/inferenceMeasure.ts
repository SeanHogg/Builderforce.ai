/**
 * Measure one on-device inference variant (an engine configuration) end to end in a real
 * Chromium, through the `inference` harness page. Returns one subject per model measured,
 * or one skipped subject saying why the variant could not be reached.
 *
 * Per model:
 *   cold   download through the model store from an empty cache      (BF_PERF_COLD_RUNS)
 *   warm   N fresh pages over the now-warm cache: load, then one measured completion
 *          (time to first token, decode, prefill, peak heap)         (BF_PERF_RUNS)
 *   reuse  the same long prompt twice in one page: did the KV prefix cache restore tokens
 */
import type { Browser } from '@playwright/test';
import type { ModuleServer } from './moduleServer';
import { startHeapSampler, HEAP_SCOPE } from './cdp';
import { openPerfPage } from './fixtures';
import { noModelReason, selectModels, type ModelRow } from './modelSelection';
import { callPage, type InferenceVariant } from './pageApi';
import { metricOf, repeat } from './repeat';
import { skipped, skippedSubject, subject, type SubjectResult } from './result';
import type { PerfConfig } from './config';
import { INFERENCE_TARGETS, isOneBClass, targetFor } from './targets';

export const INFERENCE_METRICS = [
  'modelDownloadColdMs', 'modelLoadWarmMs', 'timeToFirstTokenMs', 'decodeTokensPerSecond',
  'prefillTokensPerSecond', 'peakJsHeapMB', 'prefixReusedTokens',
] as const;

const COMPLETION_TOKENS = 64;
const BYTES_PER_MB = 1024 * 1024;

interface Args {
  browser: Browser;
  harness: ModuleServer;
  variant: InferenceVariant;
  config: PerfConfig;
}

const message = (error: unknown): string => (error instanceof Error ? error.message : String(error));

export async function measureVariant({ browser, harness, variant, config }: Args): Promise<SubjectResult[]> {
  const context = await browser.newContext();
  try {
    const opened = await openPerfPage(context, harness, 'inference');
    if (opened.loadError) return [skippedSubject(variant, INFERENCE_METRICS, `harness page failed to load: ${opened.loadError}`)];
    let rows: ModelRow[];
    try {
      rows = await callPage(opened.page, 'perfInference', 'models', variant);
    } catch (error) {
      return [skippedSubject(variant, INFERENCE_METRICS, `engine could not list models: ${message(error)}`)];
    }
    const models = selectModels(rows, { max: config.modelsPerEngine, pinned: config.pinnedModels });
    if (models.length === 0) return [skippedSubject(variant, INFERENCE_METRICS, noModelReason(rows))];
    await opened.page.close();
    const subjects: SubjectResult[] = [];
    for (const row of models) subjects.push(await measureModel({ browser, harness, variant, config }, context, row));
    return subjects;
  } finally {
    await context.close();
  }
}

async function measureModel(args: Args, context: Awaited<ReturnType<Browser['newContext']>>, row: ModelRow): Promise<SubjectResult> {
  const { harness, variant, config } = args;
  const name = `${variant}: ${row.label}`;
  const notes = { ref: row.ref, params: row.params, downloadBytes: row.bytes, backend: row.backend ?? 'n/a', heapScope: HEAP_SCOPE, tokensPerSecondBasis: 'completion tokens after the first / decode seconds' };
  const oneB = isOneBClass(row.params);
  const entry = subject(name, { ...notes, targetsApply: oneB });

  // The browser's built-in model is managed by the browser: it cannot be fetched or deleted from here.
  const managed = variant === 'browser';
  if (managed && row.state !== 'ready') {
    return skippedSubject(name, INFERENCE_METRICS, 'the built-in model is not installed in this profile (its download needs a user gesture)', entry.notes);
  }

  const ensure = await openPerfPage(context, harness, 'inference');
  if (ensure.loadError) return skippedSubject(name, INFERENCE_METRICS, `harness page failed to load: ${ensure.loadError}`, entry.notes);
  const download = managed
    ? { results: [] as number[], error: 'the built-in model is managed by the browser, not downloaded here' }
    : await repeat(config.coldRuns, async () => {
        await callPage(ensure.page, 'perfInference', 'remove', variant, row.ref).catch(() => undefined);
        return (await callPage(ensure.page, 'perfInference', 'download', variant, row.ref)).ms;
      });
  await ensure.page.close();

  const warm = await repeat(config.runs, async () => {
    const opened = await openPerfPage(context, harness, 'inference');
    if (opened.loadError) throw new Error(opened.loadError);
    const sampler = await startHeapSampler(opened.page);
    try {
      const load = await callPage(opened.page, 'perfInference', 'load', variant, row.model);
      await callPage(opened.page, 'perfInference', 'clearPrefixCache', variant);
      const chat = await callPage(opened.page, 'perfInference', 'chat', variant, row.model, { maxTokens: COMPLETION_TOKENS, prompt: 'long' });
      return { loadMs: load.ms, chat, peakHeap: await sampler.stop() };
    } finally {
      await sampler.stop().catch(() => 0);
      await opened.page.close();
    }
  });

  const reuse = await repeat(1, async () => {
    const opened = await openPerfPage(context, harness, 'inference');
    if (opened.loadError) throw new Error(opened.loadError);
    try {
      await callPage(opened.page, 'perfInference', 'load', variant, row.model);
      await callPage(opened.page, 'perfInference', 'chat', variant, row.model, { maxTokens: 8, prompt: 'long' });
      return await callPage(opened.page, 'perfInference', 'chat', variant, row.model, { maxTokens: 8, prompt: 'long' });
    } finally {
      await opened.page.close();
    }
  });

  const judged = (metric: string) => (oneB ? targetFor(metric, INFERENCE_TARGETS) : undefined);
  entry.metrics = {
    modelDownloadColdMs: metricOf({ results: download.results, ...(download.error ? { error: download.error } : {}) }, 'ms', (ms) => ms),
    modelLoadWarmMs: metricOf(warm, 'ms', (r) => r.loadMs),
    timeToFirstTokenMs: metricOf(warm, 'ms', (r) => r.chat.timeToFirstTokenMs, { target: judged('timeToFirstTokenMs') }),
    decodeTokensPerSecond: metricOf(warm, 'tok/s', (r) => r.chat.decodeTokensPerSecond, { target: judged('decodeTokensPerSecond'), whenMissing: 'the completion was too short to time a decode' }),
    prefillTokensPerSecond: metricOf(warm, 'tok/s', (r) => r.chat.prefillTokensPerSecond, { whenMissing: 'the engine reports no prompt-token count' }),
    peakJsHeapMB: metricOf(warm, 'MB', (r) => r.peakHeap / BYTES_PER_MB),
    prefixReusedTokens: metricOf(reuse, 'tokens', (r) => r.reusedTokens, { whenMissing: 'the engine exposes no KV prefix port' }),
  };
  if (!oneB) entry.metrics.timeToFirstTokenMs = entry.metrics.timeToFirstTokenMs ?? skipped('n/a');
  return entry;
}
