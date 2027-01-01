/**
 * Which agents a session may give work to, and who leads which area: the ONE list behind the picker, the panel and the World.
 *
 * An agent is listed whether or not anything is set up behind it: a built-in executive without an agent of its own yet is
 * assigned by its seat.
 */
import { manifestAgentIdOf, manifestAgentRef } from '@builderforce/agent-workforce';
import type { TeamRosterMember } from '@/lib/kernel/kernelApi';
import type { Seat } from '@/lib/seats';
import type { SessionAgent, SessionAgentKind } from '@/lib/sessionAgentsApi';

/** Who usually leads each area. A suggestion: any agent can be assigned anywhere. */
export const SUGGESTED_LEADS = [
  { area: 'idea', seat: 'CEO' },
  { area: 'make', seat: 'CTO' },
  { area: 'run', seat: 'CRO' },
  { area: 'measure', seat: 'CFO' },
  { area: 'reach', seat: 'CMO' },
] as const satisfies readonly { area: string; seat: Seat }[];

export type LeadArea = (typeof SUGGESTED_LEADS)[number]['area'];

export interface SessionAgentOption {
  kind: SessionAgentKind;
  /** How the assignment names it. */
  ref: string;
  name: string;
  role: string | null;
  area: LeadArea | null;
}

/** The id an agent's figure, its colour and its workforce know it by: a manifest agent's is its bare id. */
export const figureIdOf = (agentRef: string): string => manifestAgentIdOf(agentRef) ?? agentRef;

const SEAT_REF_PREFIX = 'seat:';

/** The seat a roster row is, by its seat or, for an executive the roster lists without one (the CTO), by its name. */
function leadOf(member: Pick<TeamRosterMember, 'seat' | 'name'>) {
  return SUGGESTED_LEADS.find(({ seat }) => seat === member.seat) ?? (member.seat ? undefined : SUGGESTED_LEADS.find(({ seat }) => seat === member.name.trim()));
}

/** The leads in the order of their areas, then everyone else by name. */
export function sessionAgentOptions(
  members: readonly TeamRosterMember[],
  manifestAgents: readonly { id: string; role?: string | null }[],
  assigned: readonly SessionAgent[],
): SessionAgentOption[] {
  const options = new Map<string, SessionAgentOption>();
  for (const member of members) {
    if (member.kind !== 'agent') continue;
    options.set(member.id, {
      kind: member.id.startsWith(SEAT_REF_PREFIX) ? 'builtin' : 'workforce',
      ref: member.id, name: member.name, role: member.role === member.name ? null : member.role, area: leadOf(member)?.area ?? null,
    });
  }
  for (const agent of manifestAgents) {
    const ref = manifestAgentRef(agent.id);
    options.set(ref, { kind: 'manifest', ref, name: agent.id, role: agent.role ?? null, area: null });
  }
  // An assignment outlives the roster row it was made from, and is the only trace of a registered agent.
  for (const agent of assigned) {
    if (!options.has(agent.agentRef)) options.set(agent.agentRef, { kind: agent.agentKind, ref: agent.agentRef, name: agent.name ?? figureIdOf(agent.agentRef), role: null, area: null });
  }
  const rank = ({ area }: SessionAgentOption) => (area ? SUGGESTED_LEADS.findIndex((lead) => lead.area === area) : SUGGESTED_LEADS.length);
  return [...options.values()].sort((a, b) => rank(a) - rank(b) || a.name.localeCompare(b.name));
}
