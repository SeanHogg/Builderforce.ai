/**
 * The `client-build-stale` triage cause: the LATEST run failed because the browser was running
 * a build that is no longer deployed. A lazily-loaded JS chunk of the old build 404s
 * (`ChunkLoadError: Loading chunk 53615 failed.`), the request to the model never starts, and
 * the failure lands on the `llm.complete` step — which triage used to word as
 * "PROVIDER FAILURE … No failover to another model was tried", sending the reader after the
 * provider when the remedy is to reload the page.
 *
 * Measured here, ranked in `brainVerdict.ts` (above `provider-failure`), worded in
 * `brainDiagnosticsText.ts`. What counts as a chunk error is `isChunkLoadError` in
 * `@builderforce/diagnostics-report` — the ONE predicate the web app's crash recovery uses too.
 * Pure over the trace.
 */

import type { BrainTraceEvent } from './brainTraceEvent';
import type { BrainMessage } from './types';
import { splitRuns } from './runSlices';
import { isChunkLoadError } from '@builderforce/diagnostics-report';

const textOf = (value: unknown): string => {
  if (typeof value === 'string') return value;
  if (value instanceof Error) return `${value.name}: ${value.message}`;
  if (value && typeof value === 'object') {
    const message = (value as { message?: unknown }).message;
    if (typeof message === 'string') return message;
  }
  return '';
};

const isFailed = (ev: BrainTraceEvent): boolean => ev.isError === true || ev.category === 'error';

/**
 * The LATEST run's TERMINAL failure, as its message, when that failure is a stale-build chunk
 * load; null otherwise. Only the run's LAST failed step is read, and only while no completion
 * succeeded after it: a chunk error early in a run that then reached the model (and failed on
 * the provider, or recovered) does not explain how the run ended, so it never names the cause.
 */
export function clientBuildStaleInTrace(events: readonly BrainTraceEvent[], messages: readonly BrainMessage[] = []): string | null {
  const slices = splitRuns(events, messages);
  const run = slices[slices.length - 1]?.events ?? [];
  let lastFailed = -1;
  for (let i = run.length - 1; i >= 0; i -= 1) if (isFailed(run[i]!)) { lastFailed = i; break; }
  if (lastFailed < 0) return null;
  const failure = run[lastFailed]!;
  if (!isChunkLoadError(failure.result)) return null;
  const recovered = run.slice(lastFailed + 1).some((ev) => ev.label === 'llm.complete' && !isFailed(ev));
  return recovered ? null : textOf(failure.result);
}

/** The `client-build-stale` verdict sentence. */
export function clientBuildStaleVerdict(message: string | null | undefined): string {
  const detail = message ? ` (${message})` : '';
  return `CLIENT BUILD OUT OF DATE — reload the page. The browser is running a build that is no longer deployed: a lazily-loaded script of that build could not be fetched${detail}, so the request never reached a model. This is not a provider failure and no failover could help; reloading loads the current build.`;
}
