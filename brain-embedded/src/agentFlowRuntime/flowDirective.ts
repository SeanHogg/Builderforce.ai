/**
 * The Agent Flow DIRECTIVE a Work run carries: who executes and who reviews, as model-facing text. Chat mode and sub-agents get none:
 * roles are about who makes and who checks a change. Host-agnostic: the host attaches the text to whatever its run directives are.
 */
import { BUILDERFORCE_FLOW_AGENT_ID, type AgentRole } from '../agentFlow';
import { normalizeChatMode } from '../chatMode';
import type { AgentFlowRun } from './flowRun';

export function labelOf(run: AgentFlowRun, id: string): string {
  const label = run.agents.find((agent) => agent.id === id)?.label;
  return label && label !== id ? `${label} (${id})` : id;
}

/** The sentence for one role: who holds it, how the lead starts it, and (BuilderForce) on what. */
function roleLine(run: AgentFlowRun, name: 'Executor' | 'Reviewer', spawnRole: 'code' | 'review', role: AgentRole | null): string {
  const reviewerClone = role === null;
  if (!reviewerClone && role.agent !== BUILDERFORCE_FLOW_AGENT_ID) {
    return `- ${name}: ${labelOf(run, role.agent)}. Start it with spawn_agent as_agent="${role.agent}" role="${spawnRole}".`;
  }
  const where = reviewerClone ? 'an independent BuilderForce clone on a different model' : 'BuilderForce';
  const how = name === 'Executor'
    ? 'You make the changes yourself (or delegate slices to clones of yourself).'
    : `Start it with spawn_agent role="${spawnRole}" and no as_agent; it must not be the model that wrote the change.`;
  const model = role?.model;
  const note = model === 'none'
    ? ' It cannot run on the BuilderForce pool: the person is signed out and chose no model on this device.'
    : model && typeof model === 'object' && model.mode === 'model'
      ? ` It runs on the model the person pinned (${model.model}).`
      : '';
  return `- ${name}: ${where}. ${how}${note}`;
}

/** The directive a Work run carries, naming the roles. Empty when the run is not a top-level Work run. */
export function agentFlowDirective(run: AgentFlowRun, scope: 'run' | 'subagent', chatMode: string | undefined): string {
  if (scope !== 'run' || normalizeChatMode(chatMode ?? 'work') !== 'work') return '';
  const { plan } = run;
  const roster = [...new Set([...plan.roster.map((agent) => agent.id), ...[plan.executor, plan.reviewer].flatMap((role) => (role && role.agent !== BUILDERFORCE_FLOW_AGENT_ID ? [role.agent] : []))])];
  return [
    `Agent Flow (${plan.mode === 'manual' ? 'Manual: the person chose the roles' : 'Auto Flow: roles chosen from the agents that are ready'}). You coordinate; changes are made by one agent and checked by a different one.`,
    roleLine(run, 'Executor', 'code', plan.executor),
    roleLine(run, 'Reviewer', 'review', plan.reviewer),
    roster.length
      ? `- Only these installed agents may be spawned as as_agent: ${roster.map((id) => labelOf(run, id)).join(', ')}. Any other local agent is refused.`
      : '- No installed agent is on the roster, so spawn only BuilderForce clones (omit as_agent).',
    '- The reviewer must not be the executor: never ask the agent that made a change to review it.',
  ].join('\n');
}

/**
 * The run's directives with the Agent Flow directive attached (`agentFlow`). `empty` is the host's directives with nothing in them
 * (its own rules and hooks seams) that `base` is laid over, so a host whose directives have required members still gets them; a run with no directive text keeps `base` exactly as it was.
 */
export function withAgentFlowDirective<D extends { agentFlow?: string }>(
  base: D | undefined,
  run: AgentFlowRun | undefined,
  scope: 'run' | 'subagent',
  chatMode: string | undefined,
  empty?: Partial<D>,
): D | undefined {
  const text = run ? agentFlowDirective(run, scope, chatMode) : '';
  if (!text) return base;
  return { ...empty, ...base, agentFlow: text } as D;
}
