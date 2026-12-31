/**
 * The Agents tab's ONE list, as data: a row per agent with its sentence and its controls, the columns, the model lines under
 * BuilderForce, the fold over the agents that cannot run and the note under the list. Every sentence and every gate is decided
 * here; the components only draw it.
 */
import {
  BUILDERFORCE_FLOW_AGENT_ID,
  DEFAULT_PERSONA,
  activeModelKey,
  localAgentPersonaChoice,
  modelInUse,
  type AgentFlowPlan,
  type AgentFlowPolicy,
  type AgentRoleModel,
  type BrainPersonaChoice,
  type ChatModelSelection,
  type LocalAgentOption,
  type ModelIdentityContext,
  type ViewerTier,
} from '@seanhogg/builderforce-brain-embedded';
import { fill } from '../spend/format';
import { isChatMode, isFlowHelper, leadingAgent, wiredFlow } from './agentFlowView';
import type { AgentsLabels } from './agentsLabels';
import type { PromptOptionsAgents } from './agentsTypes';
import type { PromptOptionsMode } from './modeTypes';
import type { PromptOptionsLabels } from './types';
import type { AgentsModel } from './useAgentsModel';

export type AgentRoleName = 'executor' | 'reviewer';
/** What the list lets the person set per agent, beyond who leads: Auto Flow's helpers, or Manual's two roles. */
export type AgentColumn = 'helps' | AgentRoleName;

export interface AgentControl {
  checked: boolean;
  disabled: boolean;
  /** Accessible name: the agent and what the control sets. */
  label: string;
}

export interface AgentRowView {
  /** The persona value that makes this row lead; unique per row. */
  choice: BrainPersonaChoice;
  id: string;
  name: string;
  /** What the agent does in the next turn, or why it cannot run. */
  state: string;
  leads?: AgentControl;
  /** The row's control per column; a column the agent has no part in is absent. */
  controls: Partial<Record<AgentColumn, AgentControl>>;
}

export interface AgentModelLineView {
  /** `main` is the chat's model; the others are Manual roles BuilderForce holds. */
  role: 'main' | AgentRoleName;
  caption: string;
  /** The model it runs on now, and that model's funding sentence. */
  name: string;
  detail?: string;
  /** The picked row of the line's list (`''` = none). */
  activeKey: string;
}

export interface AgentListView {
  columns: readonly AgentColumn[];
  /** BuilderForce's own row. */
  brain: AgentRowView;
  modelLines: AgentModelLineView[];
  /** The agents that can run, plus a leading one that cannot. */
  agents: AgentRowView[];
  /** The other agents that cannot run. */
  folded: AgentRowView[];
  /** Said under the list while an installed agent that can run leads. */
  note?: string;
}

const ROLES: readonly AgentRoleName[] = ['executor', 'reviewer'];

export const COLUMN_CAPTION = {
  helps: 'agentsHelps',
  executor: 'agentsExecutes',
  reviewer: 'agentsReviews',
} as const satisfies Record<AgentColumn, keyof AgentsLabels>;

const COLUMN_ARIA = {
  helps: 'agentsHelpsAria',
  executor: 'agentsExecutesAria',
  reviewer: 'agentsReviewsAria',
} as const satisfies Record<AgentColumn, keyof AgentsLabels>;

const ROLE_MODEL_CAPTION = {
  executor: 'agentsExecutesWith',
  reviewer: 'agentsReviewsWith',
} as const satisfies Record<AgentRoleName, keyof AgentsLabels>;

/** Who holds a role. No plan, or a reviewer of `null` (its own clone), is BuilderForce. */
function roleHolder(plan: AgentFlowPlan | null, role: AgentRoleName): string {
  return plan?.[role]?.agent ?? BUILDERFORCE_FLOW_AGENT_ID;
}

/** What a role BuilderForce holds runs on; its clone reviewer (`null` in the plan) runs on the pool, which signed out does not exist. */
function brainRoleModel(plan: AgentFlowPlan | null, role: AgentRoleName, tier: ViewerTier): AgentRoleModel {
  return plan?.[role]?.model ?? (tier === 'signedOut' ? 'none' : { mode: 'auto' });
}

function columnsOf(policy: AgentFlowPolicy | undefined, installed: readonly LocalAgentOption[]): readonly AgentColumn[] {
  if (!policy) return [];
  if (policy.mode === 'manual') return ROLES;
  return installed.some(isFlowHelper) ? ['helps'] : [];
}

export interface AgentListInput {
  agents: PromptOptionsAgents | undefined;
  agentsModel: AgentsModel;
  mode: Pick<PromptOptionsMode, 'value'> | undefined;
  /** The chat's model choice; undefined on a surface with none, which then shows no model lines. */
  selection: ChatModelSelection | undefined;
  /** What the chat's model is called; null when there is none to run on (signed out, nothing picked). */
  inUse: { name: string; detail: string } | null;
  identity: ModelIdentityContext;
  labels: PromptOptionsLabels;
}

export function agentListView({ agents, agentsModel, mode, selection, inUse, identity, labels }: AgentListInput): AgentListView {
  const { tier, installed, items } = agentsModel;
  const chat = isChatMode(mode);
  const leader = leadingAgent(agents);
  const policy = chat ? undefined : wiredFlow(agents);
  const plan = policy ? agentsModel.plan : null;
  const columns = columnsOf(policy, installed);
  const listed = leader && !installed.some((agent) => agent.id === leader.id) ? [...installed, leader] : installed;
  const canLead = !!agents?.coordinator && listed.length > 0;
  const source = agents?.coordinator ? labels.agentsOwnSubscription : labels.agentsAppTeam;

  const controls = (name: string, offered: readonly AgentColumn[], checked: (column: AgentColumn) => boolean): AgentRowView['controls'] => {
    const out: AgentRowView['controls'] = {};
    for (const column of offered) {
      out[column] = { checked: !leader && checked(column), disabled: !!leader, label: fill(labels[COLUMN_ARIA[column]], { name }) };
    }
    return out;
  };
  const leads = (name: string, checked: boolean, disabled: boolean): Pick<AgentRowView, 'leads'> =>
    (canLead ? { leads: { checked, disabled, label: fill(labels.agentsLeadsAria, { name }) } } : {});

  const brainRoles = ROLES.filter((role) => roleHolder(plan, role) === BUILDERFORCE_FLOW_AGENT_ID);

  const brainState = (): string => {
    if (leader) return labels.agentsReady;
    if (chat) return labels.agentsAnswers;
    if (brainRoles.length === 0) return labels.agentsPlans;
    const does = brainRoles.length === ROLES.length ? labels.agentsWholeTurn : labels[COLUMN_CAPTION[brainRoles[0]!]];
    // A role with no model of its own still runs on the chat's (a model on this device), so only say "no model" when there is neither.
    const stuck = !inUse && brainRoles.some((role) => brainRoleModel(plan, role, tier) === 'none');
    return stuck ? fill(labels.agentsRoleOn, { role: does, source: labels.agentsNoModel }) : does;
  };

  const agentState = (agent: LocalAgentOption): string => {
    if (!agent.available) return agent.detail ?? labels.agentsUnavailable;
    if (leader?.id === agent.id) return chat ? labels.agentsAnswers : labels.agentsWholeTurnOwn;
    const role = !leader && isFlowHelper(agent) ? ROLES.find((name) => roleHolder(plan, name) === agent.id) : undefined;
    return role ? fill(labels.agentsRoleOn, { role: labels[COLUMN_CAPTION[role]], source }) : source;
  };

  const agentControls = (agent: LocalAgentOption): AgentRowView['controls'] => (isFlowHelper(agent)
    ? controls(agent.label, columns, (column) => (column === 'helps' ? !policy?.disabled.includes(agent.id) : roleHolder(plan, column) === agent.id))
    : {});

  const agentRow = (agent: LocalAgentOption): AgentRowView => ({
    choice: localAgentPersonaChoice(agent.id),
    id: agent.id,
    name: agent.label,
    state: agentState(agent),
    ...leads(agent.label, leader?.id === agent.id, !agent.available),
    controls: agentControls(agent),
  });

  const brain: AgentRowView = {
    choice: DEFAULT_PERSONA,
    id: BUILDERFORCE_FLOW_AGENT_ID,
    name: labels.agentsBuilderForce,
    state: brainState(),
    ...leads(labels.agentsBuilderForce, !leader, false),
    controls: controls(labels.agentsBuilderForce, columns.filter((column) => column !== 'helps'), (column) => brainRoles.some((role) => role === column)),
  };

  const mainName = { name: inUse?.name ?? labels.agentsNoModel, ...(inUse ? { detail: inUse.detail } : {}) };
  const roleLine = (role: AgentRoleName): AgentModelLineView => {
    const model = brainRoleModel(plan, role, tier);
    const picked = typeof model === 'object' ? model : undefined;
    return {
      role,
      caption: labels[ROLE_MODEL_CAPTION[role]],
      ...(picked ? modelInUse(picked, items, labels, undefined, identity) : mainName),
      activeKey: picked ? activeModelKey(picked) : '',
    };
  };
  const modelLines: AgentModelLineView[] = leader || !selection ? [] : [
    { role: 'main', caption: labels.agentsModel, ...mainName, activeKey: activeModelKey(selection) },
    ...(policy?.mode === 'manual' ? brainRoles.map(roleLine) : []),
  ];

  // A leading agent that cannot run is never hidden: the chat is pointed at it.
  const shown = (agent: LocalAgentOption) => agent.available || agent.id === leader?.id;
  return {
    columns,
    brain,
    modelLines,
    agents: listed.filter(shown).map(agentRow),
    folded: listed.filter((agent) => !shown(agent)).map(agentRow),
    ...(leader?.available && !chat ? { note: fill(labels.agentsRunsAlone, { name: leader.label }) } : {}),
  };
}
