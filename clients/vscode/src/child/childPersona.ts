/**
 * WHO a child run is — the one decision a delegation makes about it.
 *
 * A sub-agent is a CLONE of the run that spawned it: the same run (`brainRunHost.ts` runs
 * both through one `runTurn`), the same catalog, the same approval gate, the same
 * execution. There is no child loop, no child catalog and no child policy. A delegation
 * decides only who the child runs AS — a workspace agent, staffed into the role if nobody
 * fitting was named.
 */

import { DELEGATION_DELIVERY_ROLES, staffDelegation, type ModelRole } from "@builderforce/agent-tools";
import type { LocalAgentOption } from "@seanhogg/builderforce-brain-embedded";
import { BUILDERFORCE_AGENT_ID } from "../agents/localAgentTypes";
import { childFlowPlan, refuseAsAgent, type AgentFlowRun, type ChildFlowModel } from "../agents/agentFlowRun";
import type { ChildControls, ChildRequest, ChildRuntime } from "./childRunSpawner";

/** One workspace agent as a child runs AS it. */
export interface ResolvedPersona {
  ref: string;
  name: string;
  brief: string;
  roleKeys?: readonly string[];
}

/** What the delegation tools need from the host. */
export interface SubagentToolDeps {
  /** The owner's handle on its children. Absent ⇒ this surface cannot host a child run. */
  children?: ChildControls;
  /**
   * Resolve one of the WORKSPACE's own agents (Ada, Kevin, Bob…) to the brief the child
   * should run as. Absent ⇒ `as_agent` is refused rather than silently ignored. `null`
   * means "no such agent", not "reader failed".
   */
  personaBrief?(agent: string): Promise<ResolvedPersona | null>;
  /**
   * Staff a delivery ROLE on this run's project — the project's capable teammate, or a
   * newly HIRED agent holding the role — and assign `ticket` to it. Absent, or null, ⇒
   * the slice falls back to an on-demand persona.
   */
  staffRole?(role: string, ticket?: string): Promise<(ResolvedPersona & { created?: boolean }) | null>;
  /**
   * The installed local ACP agents (Codex, Gemini CLI, ...) a child may run ON instead of a BuilderForce clone run
   * (`LocalAgentRegistry.list`). Absent ⇒ `as_agent` only names workspace agents.
   */
  localAgents?(): Promise<readonly LocalAgentOption[]>;
  /** The same list, read once per run, so the spawn tools' descriptions can name it synchronously (`localAgentRosterNote`). */
  localAgentRoster?: readonly LocalAgentOption[];
  /** This run's Agent Flow: which local agents may be spawned, and the model each role runs on. Absent ⇒ no roster limit and the owner's model. */
  agentFlow?: AgentFlowRun;
  /** The model the owner run was started on; a signed-out role with no pin runs on it when it is a local model (`childFlowPlan`). */
  ownerModel?: string;
}

/** A resolved persona, or a refusal the owner can act on. */
export type ChildPersona =
  | { ok: true; persona?: { name: string; brief: string }; asAgent?: { ref: string; name: string }; runtime?: ChildRuntime; note?: string; flowModel?: ChildFlowModel }
  | { ok: false; error: string };

/**
 * WHO does a slice. An unresolvable name is REFUSED rather than run anonymously: an owner
 * that believes Ada did the work will report that she did. A slice that needs a delivery
 * role (Developer for code, QA for verify) is STAFFED when nobody fitting was named — the
 * project's capable teammate takes it, or one is hired — and the child runs AS that real
 * agent. Only where the host cannot staff does it fall back to an on-demand role persona.
 */
export async function resolveChildPersona(
  deps: SubagentToolDeps,
  asAgentName: string,
  role: ModelRole,
  ticket?: string,
): Promise<ChildPersona> {
  const flow = deps.agentFlow;
  if (!flow) return resolveWho(deps, asAgentName, role, ticket);
  // The person's Agent Flow: an agent they turned off is refused; a BuilderForce role runs on the model they chose for it,
  // or (no model: signed out) on a roster agent, or the child is refused with the fix.
  const refusal = refuseAsAgent(flow, asAgentName);
  if (refusal) return { ok: false, error: refusal };
  const plan = childFlowPlan(flow, role, asAgentName, deps.ownerModel);
  if (!plan.ok) return { ok: false, error: plan.error };
  const who = await resolveWho(deps, plan.asAgent ?? asAgentName, role, ticket);
  return who.ok && plan.model && !who.runtime ? { ...who, flowModel: plan.model } : who;
}

async function resolveWho(
  deps: SubagentToolDeps,
  asAgentName: string,
  role: ModelRole,
  ticket?: string,
): Promise<ChildPersona> {
  const needed = DELEGATION_DELIVERY_ROLES[role];
  if (!asAgentName) return needed ? staffChild(deps, needed, ticket) : { ok: true };
  const local = await localAgentRuntime(deps, asAgentName);
  if (local) return local;
  const resolved = await deps.personaBrief?.(asAgentName).catch(() => null);
  if (!resolved) {
    return {
      ok: false,
      error: `no agent named '${asAgentName}' in this workspace — use builtin_chats_list_agents or builtin_cloud_agents_list_mine and pass its exact name or id`,
    };
  }
  const staffing = staffDelegation(resolved, role);
  if (staffing.kind === "on-demand") {
    return staffChild(deps, needed!, ticket, { persona: staffing.persona, note: staffing.note, named: resolved.name });
  }
  return { ok: true, persona: { name: resolved.name, brief: resolved.brief }, asAgent: { ref: resolved.ref, name: resolved.name } };
}

/** The ACP prefix a local-agent child's chat chip carries as its ref. */
const LOCAL_AGENT_REF_PREFIX = "acp:";

/**
 * `as_agent` naming an installed local ACP agent (matched case-insensitively against the registry's OWN ids, never used as a
 * command): the child runs on that agent. The BuilderForce runtime itself is excluded — naming it is an ordinary clone run.
 * Null when the name is no local agent, so the workspace-agent lookup decides.
 */
async function localAgentRuntime(deps: SubagentToolDeps, asAgentName: string): Promise<ChildPersona | null> {
  const wanted = asAgentName.toLowerCase();
  if (!deps.localAgents || wanted === BUILDERFORCE_AGENT_ID) return null;
  const agents = await deps.localAgents();
  const agent = agents.find((a) => a.id.toLowerCase() === wanted);
  if (!agent) return null;
  if (!agent.available) {
    return { ok: false, error: `local agent '${agent.label}' is not available${agent.detail ? `: ${agent.detail}` : ""}` };
  }
  return {
    ok: true,
    runtime: { agentId: agent.id, label: agent.label },
    asAgent: { ref: `${LOCAL_AGENT_REF_PREFIX}${agent.id}`, name: agent.label },
  };
}

/** The part of a spawn request WHO decides — shared by `spawn_agent` and its fan-out, so both hand a child the same fields. */
export function childRequestOf(who: Extract<ChildPersona, { ok: true }>): Pick<ChildRequest, "persona" | "asAgent" | "runtime" | "flowModel"> {
  return {
    ...(who.flowModel ? { flowModel: who.flowModel } : {}),
    ...(who.persona ? { persona: who.persona } : {}),
    ...(who.asAgent ? { asAgent: who.asAgent } : {}),
    ...(who.runtime ? { runtime: who.runtime } : {}),
  };
}

/** The installed local ACP agents a lead may name as `as_agent`, appended to the spawn tools' descriptions. Empty when none is available. */
export function localAgentRosterNote(agents: readonly LocalAgentOption[]): string {
  const ready = agents.filter((a) => a.available && a.id.toLowerCase() !== BUILDERFORCE_AGENT_ID);
  if (!ready.length) return "";
  return `\n\nInstalled local agents you may pass as as_agent (the slice then runs on that agent, not a clone): ${ready.map((a) => `${a.id} (${a.label})`).join(", ")}.`;
}

async function staffChild(
  deps: SubagentToolDeps,
  roleKey: string,
  ticket: string | undefined,
  fallback?: { persona: { name: string; brief: string }; note: string; named: string },
): Promise<ChildPersona> {
  const staffed = await deps.staffRole?.(roleKey, ticket).catch(() => null);
  if (staffed) {
    const why = fallback ? `${fallback.named} does not hold ${roleKey}, so ` : "";
    const how = staffed.created ? `${staffed.name} was hired as ${roleKey} for this project` : `${staffed.name} (${roleKey}) took it`;
    return {
      ok: true,
      persona: { name: staffed.name, brief: staffed.brief },
      asAgent: { ref: staffed.ref, name: staffed.name },
      note: `${why}${how}${ticket ? ` and ticket ${ticket} is assigned to them` : ""}.`,
    };
  }
  return fallback ? { ok: true, persona: fallback.persona, note: fallback.note } : { ok: true };
}
