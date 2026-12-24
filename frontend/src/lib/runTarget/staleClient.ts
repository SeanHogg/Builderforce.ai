/**
 * A run that could not load its own code because this tab is older than the deployed Builderforce (a long-open tab
 * after a deploy: `Loading chunk 70246 failed.`). Never "the runtime could not start": the failure goes to the app's
 * ONE chunk recovery (`recoverIfChunkLoadError` — a guarded reload, or the "new version" notice while work is unsaved)
 * and the run declines as `staleClient`, which the terminal and the stopped card word plainly.
 *
 * The one test every run-path catch asks, so none of them swallows a stale chunk into a generic decline.
 */
import { recoverIfChunkLoadError } from '@/lib/chunkErrorRecovery';
import type { RunDecline } from './runTarget';

/** For a chunk-load failure: start the recovery and answer the `staleClient` decline (the error's words as its detail). Otherwise null. */
export function staleClientDecline(error: unknown): (RunDecline & { code: 'staleClient'; detail: string }) | null {
  if (!recoverIfChunkLoadError(error)) return null;
  return { code: 'staleClient', detail: error instanceof Error ? error.message : String(error) };
}
