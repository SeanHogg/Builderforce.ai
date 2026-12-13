/**
 * Agent Flow AT RUN TIME, host-agnostic: the plan (`planAgentFlow`) turned into the facts a Work run needs: the roster the spawn
 * tools enforce and which names are local agents. The directive (`flowDirective.ts`) and the per-child model plan
 * (`childFlowPlan.ts`) read this run. Pure: a host reads its roster, policy and tier through the ports (`flowPorts.ts`).
 */
import { planAgentFlow, BUILDERFORCE_FLOW_AGENT_ID, type AgentFlowPlan, type AgentFlowPolicy } from '../agentFlow';
import type { LocalAgentOption } from '../localAgents';
import type { ViewerTier } from '../modelIdentity';

/** One run's resolved Agent Flow. */
export interface AgentFlowRun {
  plan: AgentFlowPlan;
  tier: ViewerTier;
  /** Every agent the roster listed (ready or not): labels, and which names are LOCAL agents. */
  agents: readonly LocalAgentOption[];
  /** Lower-cased ids of the local agents (never BuilderForce itself) a lead may spawn: the roster plus any ready pinned role holder. */
  spawnable: ReadonlySet<string>;
  /** Lower-cased ids of every local agent the roster knows, ready or not. */
  localIds: ReadonlySet<string>;
}

export function createAgentFlowRun(agents: readonly LocalAgentOption[], policy: AgentFlowPolicy, tier: ViewerTier, byoIds?: ReadonlySet<string>): AgentFlowRun {
  const plan = planAgentFlow(agents, policy, tier, byoIds);
  const isLocal = (id: string): boolean => id.toLowerCase() !== BUILDERFORCE_FLOW_AGENT_ID;
  const spawnable = new Set(plan.roster.map((agent) => agent.id.toLowerCase()));
  // A pinned role holder was proven ready by the planner; the person chose it, so it may be spawned even if Auto Flow had it off.
  for (const role of [plan.executor, plan.reviewer]) if (role && isLocal(role.agent)) spawnable.add(role.agent.toLowerCase());
  const localIds = new Set(agents.filter((agent) => isLocal(agent.id)).map((agent) => agent.id.toLowerCase()));
  return { plan, tier, agents, spawnable, localIds };
}

/** The refusal for an `as_agent` naming a READY local agent that is not on this run's roster; undefined when the name may go on. */
export function refuseAsAgent(run: AgentFlowRun, asAgent: string): string | undefined {
  const wanted = asAgent.trim().toLowerCase();
  if (!wanted || wanted === BUILDERFORCE_FLOW_AGENT_ID || !run.localIds.has(wanted) || run.spawnable.has(wanted)) return undefined;
  const agent = run.agents.find((entry) => entry.id.toLowerCase() === wanted);
  // An agent that is not ready is refused by the persona resolver with its own reason (why it cannot start).
  if (agent && !agent.available) return undefined;
  const allowed = [...run.spawnable];
  return `'${asAgent.trim()}' is not on this run's Agent Flow roster (the person turned it off in the Agents tab). ${allowed.length ? `Spawn one of: ${allowed.join(', ')}, or omit as_agent for a BuilderForce clone.` : 'Omit as_agent to spawn a BuilderForce clone.'}`;
}
