/**
 * What the Agents tab and the composer's Flow chip SAY about an Agent Flow plan - pure, so the pane, the chip and
 * their tests read one set of sentences. The plan itself is brain-embedded's `planAgentFlow`; nothing here decides.
 */
import {
  BUILDERFORCE_FLOW_AGENT_ID,
  isCloneReviewer,
  productModelName,
  type AgentFlowPlan,
  type AgentFlowPolicy,
  type AgentRole,
  type LocalAgentOption,
  type ModelIdentityContext,
  type ModelItem,
} from '@seanhogg/builderforce-brain-embedded';
import type { AgentsLabels } from './agentsLabels';
import type { PromptOptionsLabels } from './types';

/** The display name of an agent id: BuilderForce, an installed agent's label, or the id itself. */
export function flowAgentName(id: string, agents: readonly LocalAgentOption[], labels: Pick<AgentsLabels, 'agentsBuilderForce'>): string {
  if (id === BUILDERFORCE_FLOW_AGENT_ID) return labels.agentsBuilderForce;
  return agents.find((agent) => agent.id === id)?.label ?? id;
}

/** What a role runs on, in words: the routed product, a pinned model, or the agent's own subscription. */
export function flowRoleModelText(
  role: AgentRole,
  items: readonly ModelItem[],
  identity: ModelIdentityContext,
  labels: Pick<PromptOptionsLabels, 'agentsOwnSubscription' | 'agentsNoModel' | 'poolLabel'>,
): string {
  const model = role.model;
  if (model === 'agent-own') return labels.agentsOwnSubscription;
  if (model === 'none') return labels.agentsNoModel;
  if (model.mode === 'auto') return productModelName(identity);
  if (model.mode === 'byo_pool') return labels.poolLabel;
  return items.find((item) => item.key === `model:${model.model}`)?.label ?? model.model;
}

/** Fill `{token}` placeholders. */
export function fillTokens(template: string, values: Readonly<Record<string, string>>): string {
  return template.replace(/\{(\w+)\}/g, (match, key: string) => values[key] ?? match);
}

/**
 * The Flow chip: `Auto Flow · Builderforce Free`, or `Manual · BuilderForce → Codex`.
 * `modelName` is what BuilderForce runs on (omitted when it runs on nothing, e.g. signed out on Auto).
 */
export function flowChipLabel(input: {
  plan: AgentFlowPlan;
  policy: AgentFlowPolicy;
  agents: readonly LocalAgentOption[];
  labels: PromptOptionsLabels;
  modelName?: string;
}): string {
  const { plan, policy, agents, labels, modelName } = input;
  if (policy.mode !== 'manual') {
    return modelName ? fillTokens(labels.agentsChipAuto, { model: modelName }) : labels.agentsChipAutoNone;
  }
  const executor = flowAgentName(plan.executor.agent, agents, labels);
  if (!plan.reviewer || isCloneReviewer(plan)) return fillTokens(labels.agentsChipManualSolo, { executor });
  const reviewer = flowAgentName(plan.reviewer.agent, agents, labels);
  return fillTokens(labels.agentsChipManual, { executor, reviewer });
}
