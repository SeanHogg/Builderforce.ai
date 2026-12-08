// No `'use client'`: plain helpers over the page's cached model lists.
/**
 * The two things every web Brain surface (the chat panel AND the canvas) derives from the shared, cached model lists and the
 * funding failover policy. One definition, so the panel's run and the canvas's run hand off, and report, the same way.
 */
import {
  failoverPickFallback,
  nextFallbackModel,
  type ChatDiagnosticsModelSurface,
  type FailoverPolicy,
} from '@seanhogg/builderforce-brain-embedded';
import type { useLlmModels } from '@/lib/useLlmModels';

type LlmModels = ReturnType<typeof useLlmModels>;

/**
 * The run's `pickFallbackModel`: the SHARED selector over the model surface, narrowed by the funding policy.
 * `strict` is true when the person pinned a model (a pinned pick never silently moves on the internal ladder).
 */
export function webPickFallbackModel(
  policy: FailoverPolicy,
  strict: boolean,
  llmModels: Pick<LlmModels, 'fundingSurface' | 'codingModels'>,
): ((tried: readonly string[]) => string | undefined) | undefined {
  return failoverPickFallback(policy, {
    strict,
    internalNext: (tried: readonly string[]) => nextFallbackModel({ ...llmModels.fundingSurface, codingModels: llmModels.codingModels }, tried),
  });
}

/** The diagnostics report's model surface: the lists the pickers already loaded, never re-fetched. */
export function diagnosticsModelSurface(llmModels: Pick<LlmModels, 'fundingSurface' | 'byoProviders' | 'canUsePremiumModels'>): ChatDiagnosticsModelSurface {
  return {
    data: llmModels.fundingSurface.data,
    byo: { models: llmModels.fundingSurface.byo.models, providers: llmModels.byoProviders },
    canUsePremiumModels: llmModels.canUsePremiumModels,
  };
}
