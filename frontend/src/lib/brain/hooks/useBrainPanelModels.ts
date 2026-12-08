import { useEffect, useMemo } from 'react';
import {
  failoverPickFallback,
  failoverPolicyFor,
  nextFallbackModel,
  routingModeForSelection,
  type FailoverPolicy,
  type FailoverSettings,
} from '@seanhogg/builderforce-brain-embedded';
import { useChatModelOptions, useLlmModels } from '@/lib/useLlmModels';
import { browserRunWindowSources } from '@/lib/brain/runWindowSources';
import { setWebFailoverContext } from '@/lib/brain/failoverContext';
import type { useBrainAccountPreferences } from './useBrainAccountPreferences';

/**
 * The model side of the Brain panel's run: the shared (module-cached) model surface,
 * the composer's `/` menu options, the explicit pick, and the two things the run loop
 * needs from that surface — the tool-call failover selector and the window fit's
 * sources. Read ABOVE the conversation hook, which consumes them; the diagnostics
 * capture reads the same cached object.
 *
 * Who may answer when a model fails is brain-embedded's ONE resolver (PRD 51 D3,
 * `failoverPolicyFor`): the same policy drives the stream's transport failover
 * (`@/lib/brain/failoverContext`) and the run's `pickFallbackModel` below.
 */
export function useBrainPanelModels(
  modelSelection: ReturnType<typeof useBrainAccountPreferences>['modelSelection'],
  failover: FailoverSettings,
) {
  const llmModels = useLlmModels();
  const { options: modelOptions, identity: modelIdentity } = useChatModelOptions();
  const selectedModel = modelSelection.mode === 'model' ? modelSelection.model : undefined;
  const routingMode = routingModeForSelection(modelSelection);
  const failoverPolicy: FailoverPolicy = useMemo(
    () => failoverPolicyFor({ model: selectedModel ?? null, routingMode, surface: llmModels.fundingSurface, settings: failover }),
    [selectedModel, routingMode, llmModels, failover],
  );
  useEffect(() => { setWebFailoverContext(llmModels.fundingSurface, failover); }, [llmModels, failover]);
  // Tool-call failover: the SHARED selector over that surface, narrowed by the funding
  // policy, so "which model next" is decided in one place for every host.
  const pickFallbackModel = useMemo(
    () => failoverPickFallback(failoverPolicy, {
      strict: modelSelection.mode === 'model',
      internalNext: (tried: readonly string[]) => nextFallbackModel({ ...llmModels.fundingSurface, codingModels: llmModels.codingModels }, tried),
    }),
    [failoverPolicy, modelSelection.mode, llmModels],
  );
  // The window fit's sources: a failover onto a smaller model is packed for its window.
  const windowSources = useMemo(() => browserRunWindowSources(llmModels.fundingSurface), [llmModels]);
  return { llmModels, modelOptions, modelIdentity, selectedModel, pickFallbackModel, failoverPolicy, windowSources };
}
