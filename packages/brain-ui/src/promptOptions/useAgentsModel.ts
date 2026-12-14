import { useMemo } from 'react';
import {
  buildModelItems,
  byoModelIds,
  planAgentFlow,
  type AgentFlowPlan,
  type LocalAgentOption,
  type ModelIdentityContext,
  type ModelItem,
  type ViewerTier,
} from '@seanhogg/builderforce-brain-embedded';
import type { PromptOptionsAgents } from './agentsTypes';
import type { PromptOptionsModel } from './ModelPane';
import type { PromptOptionsLabels } from './types';
import { useViewerTier } from './useViewerTier';

/**
 * What the `/` menu derives ONCE from what the host handed it: the viewer's account state, the model list, the ids that
 * are the person's own (BYO), the installed agents and the Agent Flow plan. The menu's chip and the Agents tab both read
 * this one value, so neither recomputes (or disagrees about) any of it.
 */
export interface AgentsModel {
  tier: ViewerTier;
  installed: readonly LocalAgentOption[];
  items: readonly ModelItem[];
  byoIds: ReadonlySet<string>;
  /** The Agent Flow plan; null when the host keeps no policy. */
  plan: AgentFlowPlan | null;
}

const NO_AGENTS: readonly LocalAgentOption[] = [];

export function useAgentsModel(
  agents: PromptOptionsAgents | undefined,
  model: PromptOptionsModel | undefined,
  labels: PromptOptionsLabels,
  identity: ModelIdentityContext,
): AgentsModel {
  const tier = useViewerTier(agents?.signedIn ?? true, identity);
  const installed = agents?.installed ?? NO_AGENTS;
  // Signed out there is no Builderforce pool: the shared builder leaves the routed row out.
  const signedIn = tier !== 'signedOut';
  const items = useMemo(
    () => (model ? buildModelItems(model.options, labels, identity, { signedIn }) : []),
    [model, labels, identity, signedIn],
  );
  // The same derivation `byoIdsOfModelOptions` makes, over the items built just above (one build, not two).
  const byoIds = useMemo(() => byoModelIds(items), [items]);
  const policy = agents?.flow;
  const plan = useMemo(() => (policy ? planAgentFlow(installed, policy, tier, byoIds) : null), [policy, installed, tier, byoIds]);
  return useMemo(() => ({ tier, installed, items, byoIds, plan }), [tier, installed, items, byoIds, plan]);
}
