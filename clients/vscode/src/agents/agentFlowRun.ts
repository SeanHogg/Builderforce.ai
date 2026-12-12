/**
 * Agent Flow AT RUN TIME: the plan (`planAgentFlow`, brain-embedded) turned into the three things a Work run needs —
 * the DIRECTIVE that names who executes and who reviews, the ROSTER the spawn tools enforce, and the MODEL a child
 * runs on for the role it was spawned for. Pure: the editor reads the registry, the policy and the viewer tier and hands
 * them in (`agentFlowRunPorts.ts`), so everything here is tested without a host.
 *
 * Chat mode and sub-agents get no role directive: roles are about who makes and who checks a change.
 */
import {
  BUILDERFORCE_FLOW_AGENT_ID,
  normalizeChatMode,
  planAgentFlow,
  type AgentFlowPlan,
  type AgentFlowPolicy,
  type AgentRole,
  type ChatModelSelection,
  type LocalAgentOption,
  type ViewerTier,
} from "@seanhogg/builderforce-brain-embedded";
import { NO_RUN_HOOKS, type RunDirectives } from "../hooks/runHooks";
import { isLocalModelRef } from "@seanhogg/builderforce-local-inference";

/** One run's resolved Agent Flow. */
export interface AgentFlowRun {
  plan: AgentFlowPlan;
  tier: ViewerTier;
  /** Every agent the registry listed (ready or not): labels, and which names are LOCAL agents. */
  agents: readonly LocalAgentOption[];
  /** Lower-cased ids of the local agents (never BuilderForce itself) a lead may spawn: the roster plus any ready pinned role holder. */
  spawnable: ReadonlySet<string>;
  /** Lower-cased ids of every local agent the registry knows, ready or not. */
  localIds: ReadonlySet<string>;
}

export function createAgentFlowRun(agents: readonly LocalAgentOption[], policy: AgentFlowPolicy, tier: ViewerTier): AgentFlowRun {
  const plan = planAgentFlow(agents, policy, tier);
  const isLocal = (id: string): boolean => id.toLowerCase() !== BUILDERFORCE_FLOW_AGENT_ID;
  const spawnable = new Set(plan.roster.map((agent) => agent.id.toLowerCase()));
  // A pinned role holder was proven ready by the planner; the person chose it, so it may be spawned even if Auto Flow had it off.
  for (const role of [plan.executor, plan.reviewer]) if (role && isLocal(role.agent)) spawnable.add(role.agent.toLowerCase());
  const localIds = new Set(agents.filter((agent) => isLocal(agent.id)).map((agent) => agent.id.toLowerCase()));
  return { plan, tier, agents, spawnable, localIds };
}

function labelOf(run: AgentFlowRun, id: string): string {
  const label = run.agents.find((agent) => agent.id === id)?.label;
  return label && label !== id ? `${label} (${id})` : id;
}

/** The sentence for one role: who holds it, how the lead starts it, and (BuilderForce) on what. */
function roleLine(run: AgentFlowRun, name: "Executor" | "Reviewer", spawnRole: "code" | "review", role: AgentRole | null): string {
  const reviewerClone = role === null;
  if (!reviewerClone && role.agent !== BUILDERFORCE_FLOW_AGENT_ID) {
    return `- ${name}: ${labelOf(run, role.agent)}. Start it with spawn_agent as_agent="${role.agent}" role="${spawnRole}".`;
  }
  const where = reviewerClone ? "an independent BuilderForce clone on a different model" : "BuilderForce";
  const how = name === "Executor"
    ? "You make the changes yourself (or delegate slices to clones of yourself)."
    : `Start it with spawn_agent role="${spawnRole}" and no as_agent; it must not be the model that wrote the change.`;
  const model = role?.model;
  const note = model === "none"
    ? " It cannot run on the BuilderForce pool: the person is signed out and chose no model on this device."
    : model && typeof model === "object" && model.mode === "model"
      ? ` It runs on the model the person pinned (${model.model}).`
      : "";
  return `- ${name}: ${where}. ${how}${note}`;
}

/** The directive a Work run carries, naming the roles. Empty when the run is not a top-level Work run. */
export function agentFlowDirective(run: AgentFlowRun, scope: "run" | "subagent", chatMode: string | undefined): string {
  if (scope !== "run" || normalizeChatMode(chatMode ?? "work") !== "work") return "";
  const { plan } = run;
  const roster = [...new Set([...plan.roster.map((agent) => agent.id), ...[plan.executor, plan.reviewer].flatMap((role) => (role && role.agent !== BUILDERFORCE_FLOW_AGENT_ID ? [role.agent] : []))])];
  return [
    `Agent Flow (${plan.mode === "manual" ? "Manual: the person chose the roles" : "Auto Flow: roles chosen from the agents that are ready"}). You coordinate; changes are made by one agent and checked by a different one.`,
    roleLine(run, "Executor", "code", plan.executor),
    roleLine(run, "Reviewer", "review", plan.reviewer),
    roster.length
      ? `- Only these installed agents may be spawned as as_agent: ${roster.map((id) => labelOf(run, id)).join(", ")}. Any other local agent is refused.`
      : "- No installed agent is on the roster, so spawn only BuilderForce clones (omit as_agent).",
    "- The reviewer must not be the executor: never ask the agent that made a change to review it.",
  ].join("\n");
}

/** The run's directives with the Agent Flow directive attached (`agentFlow`); `base` is the workspace's rules and hooks, if any. */
export function withAgentFlowDirective(
  base: RunDirectives | undefined,
  run: AgentFlowRun | undefined,
  scope: "run" | "subagent",
  chatMode: string | undefined,
): RunDirectives | undefined {
  const text = run ? agentFlowDirective(run, scope, chatMode) : "";
  if (!text) return base;
  return { rules: "", hooks: NO_RUN_HOOKS, ...base, agentFlow: text };
}

/** The refusal for an `as_agent` naming a READY local agent that is not on this run's roster; undefined when the name may go on. */
export function refuseAsAgent(run: AgentFlowRun, asAgent: string): string | undefined {
  const wanted = asAgent.trim().toLowerCase();
  if (!wanted || wanted === BUILDERFORCE_FLOW_AGENT_ID || !run.localIds.has(wanted) || run.spawnable.has(wanted)) return undefined;
  const agent = run.agents.find((entry) => entry.id.toLowerCase() === wanted);
  // An agent that is not ready is refused by the persona resolver with its own reason (why it cannot start).
  if (agent && !agent.available) return undefined;
  const allowed = [...run.spawnable];
  return `'${asAgent.trim()}' is not on this run's Agent Flow roster (the person turned it off in the Agents tab). ${allowed.length ? `Spawn one of: ${allowed.join(", ")}, or omit as_agent for a BuilderForce clone.` : "Omit as_agent to spawn a BuilderForce clone."}`;
}

/** What a child run is told about its model beyond the owner's pick. */
export interface ChildFlowModel {
  /** A model the person pinned for this role (never `auto`: auto keeps the run's own pick). */
  selection?: ChatModelSelection;
  /** Models the child must not run on (the executor's), as the gateway's `excludeModels` hint. */
  excludeModels?: readonly string[];
  /** Also exclude the owner run's own model (the executor ran on it). */
  excludeOwnerModel?: boolean;
}

export type ChildFlowPlan = { ok: true; asAgent?: string; model?: ChildFlowModel } | { ok: false; error: string };

type FlowRoleName = "executor" | "reviewer";

/** Which Agent Flow role a delegation role fills: a code slice is the executor's, a review/verify slice the reviewer's. */
export function flowRoleOf(role: string): FlowRoleName | undefined {
  if (role === "code") return "executor";
  if (role === "review" || role === "verify") return "reviewer";
  return undefined;
}

export const SIGN_IN_FIX = "sign in, or choose a model on this device (a local model) for this role in the Agents tab";

/** An installed agent that can stand in for a BuilderForce role that has no model: a roster agent other than the one holding the OTHER role. */
function standIn(run: AgentFlowRun, role: FlowRoleName): string | undefined {
  const other = role === "reviewer" ? run.plan.executor.agent : run.plan.reviewer?.agent;
  // Never the other role's holder: the reviewer must not be the executor.
  return run.plan.roster.find((agent) => agent.id !== other)?.id;
}

/** The refusal for a named local agent asked to fill one role while it holds the OTHER (the reviewer must not be the executor); undefined when it may go on. */
function refuseSameAgentBothRoles(run: AgentFlowRun, role: FlowRoleName, named: string, shown: string): string | undefined {
  const other = role === "reviewer" ? run.plan.executor : run.plan.reviewer;
  if (!other || other.agent.toLowerCase() !== named) return undefined;
  const holder = role === "reviewer" ? run.plan.reviewer : run.plan.executor;
  const mayFill = holder && holder.agent !== BUILDERFORCE_FLOW_AGENT_ID ? labelOf(run, holder.agent) : "BuilderForce itself (omit as_agent)";
  return role === "reviewer"
    ? `'${shown}' is the executor in this run's Agent Flow, so it cannot review its own change. The reviewer may be: ${mayFill}.`
    : `'${shown}' is the reviewer in this run's Agent Flow, so it cannot make the change it reviews. The executor may be: ${mayFill}.`;
}

/**
 * The model plan of one spawn: which agent the slice runs as when BuilderForce cannot hold the role, which model the
 * role runs on, and which models the reviewer must avoid. A named local agent runs on its own model (nothing to plan).
 */
export function childFlowPlan(run: AgentFlowRun, role: string, asAgent: string, ownerModel?: string): ChildFlowPlan {
  const flowRole = flowRoleOf(role);
  const named = asAgent.trim().toLowerCase();
  if (flowRole && named && run.localIds.has(named)) {
    const refusal = refuseSameAgentBothRoles(run, flowRole, named, asAgent.trim());
    return refusal ? { ok: false, error: refusal } : { ok: true };
  }
  if (!flowRole) return { ok: true };
  const holder = run.plan[flowRole];
  if (holder && holder.agent !== BUILDERFORCE_FLOW_AGENT_ID) return { ok: true };
  const planned = holder ? holder.model : run.tier === "signedOut" ? "none" : ({ mode: "auto" } as ChatModelSelection);
  // Signed out with no pin: BuilderForce has no pool model, but the model the owner itself runs on this device is a model the role can use.
  const model = planned === "none" && ownerModel && isLocalModelRef(ownerModel) ? ({ mode: "model", model: ownerModel } as ChatModelSelection) : planned;
  if (model === "none") {
    const agent = standIn(run, flowRole);
    if (agent) return { ok: true, asAgent: agent };
    return { ok: false, error: `BuilderForce cannot run the ${flowRole} here: it has no model (signed out, none chosen on this device) and no installed agent is on the roster. Fix: ${SIGN_IN_FIX}.` };
  }
  if (model === "agent-own") return { ok: true };
  const pinned = model.mode === "auto" ? undefined : model;
  const exclude = flowRole === "reviewer" && run.plan.reviewDistinctModel && pinned?.mode !== "model";
  const executorModel = run.plan.executor.model;
  const excluded = exclude && typeof executorModel === "object" && executorModel.mode === "model" ? [executorModel.model] : [];
  if (!pinned && !exclude) return { ok: true };
  return {
    ok: true,
    model: {
      ...(pinned ? { selection: pinned } : {}),
      ...(excluded.length ? { excludeModels: excluded } : {}),
      ...(exclude ? { excludeOwnerModel: true } : {}),
    },
  };
}

/** The model fields of a child's run: the owner's pick unless the role's plan replaces it; with `excludeModels` the reviewer never runs on the executor's model. */
export function flowPickFields(
  flow: ChildFlowModel | undefined,
  base: { model?: string; modelStrict?: boolean; routingMode?: "auto" | "byo_pool" },
  /** The owner's requested model and/or the models that actually served its turns (`servedModelsOf`): under auto routing only the latter exist. */
  ownerModels: string | readonly string[] | undefined,
): { model?: string; modelStrict?: boolean; routingMode?: "auto" | "byo_pool"; excludeModels?: string[] } {
  const owner = (typeof ownerModels === "string" ? [ownerModels] : [...(ownerModels ?? [])]).filter(Boolean);
  const excluded = [...new Set([...(flow?.excludeModels ?? []), ...(flow?.excludeOwnerModel ? owner : [])])];
  const selection = flow?.selection;
  if (selection?.mode === "model") return { model: selection.model, modelStrict: true, ...(excluded.length ? { excludeModels: excluded } : {}) };
  if (selection?.mode === "byo_pool") return { routingMode: "byo_pool", ...(excluded.length ? { excludeModels: excluded } : {}) };
  // The owner's pick, unless it IS an excluded model: a reviewer pinned to the executor's model would be no second opinion.
  const keep = !(base.model && excluded.includes(base.model));
  return {
    ...(keep && base.model ? { model: base.model } : {}),
    ...(keep && base.modelStrict != null ? { modelStrict: base.modelStrict } : {}),
    ...(base.routingMode ? { routingMode: base.routingMode } : {}),
    ...(excluded.length ? { excludeModels: excluded } : {}),
  };
}
