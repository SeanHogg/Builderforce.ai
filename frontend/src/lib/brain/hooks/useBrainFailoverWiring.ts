import { useEffect, useMemo } from 'react';
import {
  failoverPolicyFor,
  routingModeForSelection,
  type FailoverPolicy,
  type FailoverSettings,
} from '@seanhogg/builderforce-brain-embedded';
import { useLlmModels } from '@/lib/useLlmModels';
import { useBrowserRunWindowSources } from '@/lib/brain/runWindowSources';
import { setWebFailoverContext } from '@/lib/brain/failoverContext';
import { webPickFallbackModel } from '@/lib/brain/failoverSurface';
import type { useBrainAccountPreferences } from './useBrainAccountPreferences';

/**
 * The failover wiring a Brain run needs from the shared (module-cached) model surface, whichever surface hosts it - the web chat
 * panel (`useBrainPanelModels`) and the Canvas read ONE of these, so who may answer when a model fails is decided in one place
 * (PRD 51 D3, brain-embedded's `failoverPolicyFor`):
 *
 * - the funding POLICY (the diagnostics report states it, and the run's selector is narrowed by it);
 * - the tool-call failover SELECTOR (`pickFallbackModel`);
 * - the window fit's SOURCES (a failover onto a smaller model is packed for its window);
 * - the page's failover context, published for the stream's transport failover (`@/lib/brain/failoverContext`).
 *
 * Option-building (the `/` menu, the identity) is NOT here: only the panel has a menu.
 */
export function useBrainFailoverWiring(
  modelSelection: ReturnType<typeof useBrainAccountPreferences>['modelSelection'],
  failover: FailoverSettings,
) {
  const llmModels = useLlmModels();
  const selectedModel = modelSelection.mode === 'model' ? modelSelection.model : undefined;
  const routingMode = routingModeForSelection(modelSelection);
  const failoverPolicy: FailoverPolicy = useMemo(
    () => failoverPolicyFor({ model: selectedModel ?? null, routingMode, surface: llmModels.fundingSurface, settings: failover }),
    [selectedModel, routingMode, llmModels, failover],
  );
  useEffect(() => { setWebFailoverContext(llmModels.fundingSurface, failover); }, [llmModels, failover]);
  const pickFallbackModel = useMemo(
    () => webPickFallbackModel(failoverPolicy, modelSelection.mode === 'model', llmModels),
    [failoverPolicy, modelSelection.mode, llmModels],
  );
  const windowSources = useBrowserRunWindowSources(llmModels.fundingSurface);
  return { llmModels, selectedModel, failoverPolicy, pickFallbackModel, windowSources };
}
