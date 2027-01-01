/**
 * Which agents a session may give work to, and the area each works for: the ONE list behind the picker, the panel, the chat's
 * agent menu, the `/assign` command and the World.
 *
 * An agent is listed whether or not anything is set up behind it: a built-in executive without an agent of its own yet is
 * assigned by its seat. The areas are the table every surface colours agents by (`agentIdentity`).
 */
import { AGENT_AREAS, BUILTIN_AGENT_AREAS, builtinAgentInSeat, builtinAgentOf, type AgentArea } from '@builderforce/agent-world/identity';
import { manifestAgentIdOf, manifestAgentRef } from '@builderforce/agent-workforce';
import type { TeamRosterMember } from '@/lib/kernel/kernelApi';
import type { SessionAgent, SessionAgentKind } from '@/lib/sessionAgentsApi';

/** Who usually leads each area. A suggestion: any agent can be assigned anywhere. */
export const SUGGESTED_LEADS: readonly { area: AgentArea; seat: string }[] =
  BUILTIN_AGENT_AREAS.flatMap(({ area, lead, seat }) => (lead && seat ? [{ area, seat }] : []));

export interface SessionAgentOption {
  kind: SessionAgentKind;
  /** How the assignment names it. */
  ref: string;
  name: string;
  role: string | null;
  area: AgentArea | null;
  /** It leads its area; the area's others are its specialists. */
  lead?: true;
}

/** The id an agent's figure, its colour and its workforce know it by: a manifest agent's is its bare id. */
export const figureIdOf = (agentRef: string): string => manifestAgentIdOf(agentRef) ?? agentRef;

const SEAT_REF_PREFIX = 'seat:';

/** The built-in agent a roster row is: by its seat, by its id or, for an executive the roster lists without either (the CTO), by its name. */
function builtinOf({ id, seat, name }: Pick<TeamRosterMember, 'id' | 'seat' | 'name'>) {
  const known = builtinAgentInSeat(seat) ?? builtinAgentOf(id);
  if (known || seat) return known;
  const named = builtinAgentInSeat(name.trim());
  return named?.lead ? named : undefined;
}

/** By area, its lead first, then by name; agents of no area last. */
export function sessionAgentOptions(
  members: readonly TeamRosterMember[],
  manifestAgents: readonly { id: string; role?: string | null }[],
  assigned: readonly SessionAgent[],
): SessionAgentOption[] {
  const options = new Map<string, SessionAgentOption>();
  for (const member of members) {
    if (member.kind !== 'agent') continue;
    const builtin = builtinOf(member);
    options.set(member.id, {
      kind: member.id.startsWith(SEAT_REF_PREFIX) ? 'builtin' : 'workforce',
      ref: member.id, name: member.name, role: member.role === member.name ? null : member.role,
      area: member.area ?? builtin?.area ?? null,
      ...(builtin?.lead ? { lead: true as const } : {}),
    });
  }
  for (const agent of manifestAgents) {
    const ref = manifestAgentRef(agent.id);
    options.set(ref, { kind: 'manifest', ref, name: agent.id, role: agent.role ?? null, area: null });
  }
  // An assignment outlives the roster row it was made from, and is the only trace of a registered agent.
  for (const agent of assigned) {
    if (!options.has(agent.agentRef)) {
      options.set(agent.agentRef, { kind: agent.agentKind, ref: agent.agentRef, name: agent.name ?? figureIdOf(agent.agentRef), role: null, area: builtinAgentOf(agent.agentRef)?.area ?? null });
    }
  }
  const rank = ({ area }: SessionAgentOption) => (area ? AGENT_AREAS.indexOf(area) : AGENT_AREAS.length);
  return [...options.values()].sort((a, b) => rank(a) - rank(b) || Number(!a.lead) - Number(!b.lead) || a.name.localeCompare(b.name));
}

export interface AreaGroup {
  /** Null: the agents whose area nobody has said. */
  area: AgentArea | null;
  options: SessionAgentOption[];
}

/** The options under the area each works for, in the areas' order; an area with nobody is left out. */
export function groupByArea(options: readonly SessionAgentOption[]): AreaGroup[] {
  return [...AGENT_AREAS, null]
    .map((area) => ({ area, options: options.filter((option) => option.area === area) }))
    .filter((group) => group.options.length > 0);
}

/** The areas the workspace gave its own agents, by agent id: what the colour rule cannot know by itself. */
export const memberAreas = (members: readonly TeamRosterMember[]): ReadonlyMap<string, AgentArea> =>
  new Map(members.flatMap(({ id, area }) => (area ? [[id, area] as const] : [])));
