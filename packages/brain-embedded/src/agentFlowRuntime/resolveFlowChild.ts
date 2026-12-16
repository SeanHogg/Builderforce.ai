/**
 * WHO a spawned child runs as under an Agent Flow, as ONE decision both hosts make: an agent the person turned off is refused
 * (`refuseAsAgent`), the role's model plan is read (`childFlowPlan`), a role BuilderForce cannot hold is staffed by a roster agent (the
 * plan's stand-in), and the host then resolves the name it is left with. A child that runs as a BuilderForce clone carries the plan's
 * model fields (`flowModel`); a child that runs on another agent runs on that agent's own model, so it carries none.
 */
import { refuseAsAgent, type AgentFlowRun } from './flowRun';
import { childFlowPlan, type ChildFlowModel } from './childFlowPlan';

/** What a host answers for one name: the refusal, or who the child runs as and whether that is another agent (not a clone). */
export type FlowWho<T extends object> = ({ ok: true; onOtherAgent: boolean } & T) | { ok: false; error: string };

/** The host's resolution with the plan's model fields attached when the child is a clone. */
export type FlowChild<T extends object> = ({ ok: true; onOtherAgent: boolean; flowModel?: ChildFlowModel } & T) | { ok: false; error: string };

export async function resolveFlowChild<T extends object>(
  run: AgentFlowRun,
  role: string,
  asAgentName: string,
  ownerModel: string | undefined,
  /** The host's own resolution of the name the plan leaves (an installed agent, a workforce agent, a workspace persona, or none for a clone). */
  resolveWho: (name: string) => Promise<FlowWho<T>>,
): Promise<FlowChild<T>> {
  const refusal = refuseAsAgent(run, asAgentName);
  if (refusal) return { ok: false, error: refusal };
  const plan = childFlowPlan(run, role, asAgentName, ownerModel);
  if (!plan.ok) return { ok: false, error: plan.error };
  const who = await resolveWho(plan.asAgent ?? asAgentName);
  if (!who.ok) return who;
  return plan.model && !who.onOtherAgent ? { ...who, flowModel: plan.model } : who;
}
