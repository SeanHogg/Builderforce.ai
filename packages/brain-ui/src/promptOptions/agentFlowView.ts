/**
 * Who leads, who can help, whether an Agent Flow runs here, and what the composer's trigger says about it. Pure, so the
 * agent list (`agentRows`), the Flow switch and the trigger read one answer. The plan itself is brain-embedded's `planAgentFlow`.
 */
import {
  BUILDERFORCE_FLOW_AGENT_ID,
  isCloneReviewer,
  localAgentIdOf,
  type AgentFlowPlan,
  type AgentFlowPolicy,
  type LocalAgentOption,
} from '@seanhogg/builderforce-brain-embedded';
import { fill } from '../spend/format';
import type { AgentsLabels } from './agentsLabels';
import type { PromptOptionsAgents } from './agentsTypes';
import type { PromptOptionsMode } from './modeTypes';
import type { PromptOptionsLabels } from './types';
import type { AgentsModel } from './useAgentsModel';

/** Chat only answers: nobody helps, executes or reviews. A host that wires no mode runs turns as Work. */
export function isChatMode(mode: Pick<PromptOptionsMode, 'value'> | undefined): boolean {
  return mode?.value === 'chat';
}

/**
 * The agent that leads this chat, or undefined when BuilderForce does. A chat remembers an agent the host may no longer
 * list (uninstalled): it still leads, unavailable.
 */
export function leadingAgent(agents: Pick<PromptOptionsAgents, 'coordinator' | 'installed'> | undefined): LocalAgentOption | undefined {
  const id = localAgentIdOf(agents?.coordinator?.value);
  if (id === undefined) return undefined;
  return agents?.installed?.find((agent) => agent.id === id) ?? { id, label: id, available: false };
}

/** Whether BuilderForce can hand work to this agent. The planner never picks BuilderForce's own runtime. */
export function isFlowHelper(agent: LocalAgentOption): boolean {
  return agent.available && agent.id !== BUILDERFORCE_FLOW_AGENT_ID;
}

/** The policy, where this surface's turns run it. */
export function wiredFlow(agents: PromptOptionsAgents | undefined): AgentFlowPolicy | undefined {
  return agents?.onFlowChange ? agents.flow : undefined;
}

/**
 * The policy the next turn follows, where there is a choice to show: Work mode, BuilderForce leads, and someone can help.
 * Manual counts without helpers too, so nobody is stuck in it.
 */
export function activeFlow(agents: PromptOptionsAgents | undefined, mode: Pick<PromptOptionsMode, 'value'> | undefined): AgentFlowPolicy | undefined {
  const policy = wiredFlow(agents);
  if (!policy || isChatMode(mode) || leadingAgent(agents)) return undefined;
  return policy.mode === 'manual' || agents?.installed?.some(isFlowHelper) ? policy : undefined;
}

/** The display name of a planned agent: BuilderForce, an installed agent's label, or the id itself. */
export function flowAgentName(id: string, agents: readonly LocalAgentOption[], labels: Pick<AgentsLabels, 'agentsBuilderForce'>): string {
  if (id === BUILDERFORCE_FLOW_AGENT_ID) return labels.agentsBuilderForce;
  return agents.find((agent) => agent.id === id)?.label ?? id;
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
    return modelName ? fill(labels.agentsChipAuto, { model: modelName }) : labels.agentsChipAutoNone;
  }
  const executor = flowAgentName(plan.executor.agent, agents, labels);
  if (!plan.reviewer || isCloneReviewer(plan)) return fill(labels.agentsChipManualSolo, { executor });
  const reviewer = flowAgentName(plan.reviewer.agent, agents, labels);
  return fill(labels.agentsChipManual, { executor, reviewer });
}

/** What the trigger says beside the mode; its tooltip states the same two facts. */
export interface TriggerText {
  /** Who runs the turn: the leading agent, or the Flow chip. */
  who?: string;
  /** The model, unless `who` already says it or the leading agent brings its own. */
  model?: string;
}

export function triggerText({ agents, agentsModel, mode, modelName, labels }: {
  agents: PromptOptionsAgents | undefined;
  agentsModel: Pick<AgentsModel, 'plan' | 'installed'>;
  mode: Pick<PromptOptionsMode, 'value'> | undefined;
  modelName: string | undefined;
  labels: PromptOptionsLabels;
}): TriggerText {
  const leader = leadingAgent(agents);
  if (leader) return { who: leader.label };
  const model = modelName ? { model: modelName } : {};
  const policy = activeFlow(agents, mode);
  const { plan, installed } = agentsModel;
  if (!policy || !plan) return model;
  const who = flowChipLabel({ plan, policy, agents: installed, labels, ...(modelName ? { modelName } : {}) });
  // Auto Flow's chip names the model; Manual's names the two agents.
  return policy.mode === 'manual' ? { who, ...model } : { who };
}
