import type { FailoverSettings } from '@seanhogg/builderforce-brain-embedded';
import { useChatModelOptions } from '@/lib/useLlmModels';
import { useBrainFailoverWiring } from './useBrainFailoverWiring';
import type { useBrainAccountPreferences } from './useBrainAccountPreferences';

/**
 * The model side of the Brain panel's run: the failover wiring every host shares
 * (`useBrainFailoverWiring` - the policy, the tool-call selector, the window sources and the
 * published failover context) plus what only the panel has: the composer's `/` menu options and
 * the identity. Read ABOVE the conversation hook, which consumes them; the diagnostics capture
 * reads the same cached object.
 */
export function useBrainPanelModels(
  modelSelection: ReturnType<typeof useBrainAccountPreferences>['modelSelection'],
  failover: FailoverSettings,
) {
  const wiring = useBrainFailoverWiring(modelSelection, failover);
  const { options: modelOptions, identity: modelIdentity } = useChatModelOptions();
  return { ...wiring, modelOptions, modelIdentity };
}
