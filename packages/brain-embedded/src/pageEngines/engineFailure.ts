/**
 * Where a page engine's NON-fatal failure goes — the one reporter for the failures the
 * engines degrade around rather than throw: a probe that rejected (read as "nothing to
 * serve"), a cache lookup that failed (read as "not downloaded"), an unload or a
 * storage-persistence request that was refused, a malformed chunk dropped mid-stream,
 * an on-device store that failed to load (read as "tier off, fall through to the server"),
 * a stream or model-file read whose cancel was refused (the reader is dropped either way).
 *
 * Each of those keeps the turn working, which is exactly why it must not vanish: without
 * the reason, "my downloaded model never answers" has no answer. One line per failure,
 * in one format, so a host log or a bug report can name the engine and the stage.
 */

import type { LocalRuntimeId } from '@seanhogg/builderforce-local-inference';
import { errorMessage } from './types';

/** The step that failed. */
export type PageEngineFailureStage = 'probe' | 'chat' | 'cache_lookup' | 'support' | 'measure' | 'unload' | 'persist' | 'chunk' | 'load' | 'trap' | 'cancel' | 'tuning' | 'prefix_cache' | 'hub_lfs_lookup';

export function reportPageEngineFailure(runtime: LocalRuntimeId, stage: PageEngineFailureStage, error: unknown): void {
  console.warn(`BuilderForce page engine: ${runtime} ${stage} failed (${errorMessage(error)})`);
}

/** The step whose DECISION is logged (not a failure). */
export type PageEngineDecisionStage = 'backend' | 'tuning';

/**
 * Where an engine's explainable DECISION goes — the adaptive controller's reasoning trail
 * for the device backend it chose, and what the online learner changed. One line per
 * decision, in the same shape as a failure so a host log reads both in one stream.
 */
export function reportPageEngineDecision(runtime: LocalRuntimeId, stage: PageEngineDecisionStage, reasoning: readonly string[]): void {
  console.info(`BuilderForce page engine: ${runtime} ${stage}: ${reasoning.join('; ')}`);
}
