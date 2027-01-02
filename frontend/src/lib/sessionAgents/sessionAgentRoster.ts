/**
 * Which agents a session may give work to, and the area each works for: the ONE list behind the picker, the panel, the chat's
 * agent menu, the `/assign` command and the World.
 *
 * An agent is listed whether or not anything is set up behind it: a built-in executive without an agent of its own yet is
 * assigned by its seat. The areas are the table every surface colours agents by (`agentIdentity`).
 */
import { AGENT_AREAS, builtinAgentInSeat, builtinAgentOf, type AgentArea } from '@builderforce/agent-world/identity';
import { manifestAgentIdOf, manifestAgentRef } from '@builderforce/agent-workforce';
import type { TeamRosterMember } from '@/lib/kernel/kernelApi';
import type { SessionAgent, SessionAgentKind } from '@/lib/sessionAgentsApi';

export interface SessionAgentOption {
  kind: SessionAgentKind;
  /** How the assignment names it. */
  ref: string;
  name: string;
  role: string | null;
  area: AgentArea | null;
  /** One of the agents every workspace has. Absent: the workspace's own, its app's, or one it hired or registered. */
  builtin?: true;
  /** It leads its area; the area's other built-in agents are its specialists. */
  lead?: true;
}

/** The id an agent's figure, its colour and its workforce know it by: a manifest agent's is its bare id. */
export const figureIdOf = (agentRef: string): string => manifestAgentIdOf(agentRef) ?? agentRef;

const isSeat = (ref: string): boolean => ref.startsWith('seat:');

/** The built-in agent a roster row is, by its seat or its id. Never by its name: anybody may call an agent "CTO". */
const builtinOf = ({ id, seat }: Pick<TeamRosterMember, 'id' | 'seat'>) => builtinAgentInSeat(seat) ?? builtinAgentOf(id);

/** The workspace the list is for. Null or absent: not known, and then an id alone cannot tell whose built-in agent it names. */
export type WorkspaceId = number | string | null | undefined;

/**
 * The built-in agent of THIS workspace a ref names: a seat always is one, a row only when the number in its id is this
 * workspace's. The API reads refs by the same rule (`builtinAgentSpelling.ts`).
 */
const ownBuiltinOf = (ref: string, workspaceId: WorkspaceId) =>
  (isSeat(ref) || workspaceId === null || workspaceId === undefined || ref.endsWith(`-t${workspaceId}`) ? builtinAgentOf(ref) : undefined);

/**
 * What an agent is compared by, whichever way a ref names it: two refs are one agent when this is equal. One of the workspace's
 * built-in agents is its kind (`seat:finance` and `cfo-t12` are the CFO), a hired one is never ours, any other is its id.
 */
export function agentIdentities(members: readonly TeamRosterMember[], workspaceId?: WorkspaceId): (ref: string) => string {
  const listed = new Map(members.flatMap((member) => (member.kind === 'agent' ? [[member.id, member] as const] : [])));
  return (ref) => {
    const member = listed.get(ref);
    const builtin = member ? (member.hired ? undefined : builtinOf(member)) : ownBuiltinOf(ref, workspaceId);
    return builtin?.kind ?? ref;
  };
}

/** By area, its lead first, then by name; agents of no area last. */
export function sessionAgentOptions(
  members: readonly TeamRosterMember[],
  manifestAgents: readonly { id: string; role?: string | null }[],
  assigned: readonly SessionAgent[],
  workspaceId?: WorkspaceId,
): SessionAgentOption[] {
  const options = new Map<string, SessionAgentOption>();
  /** The workspace's own built-in agents, by kind. */
  const own = new Map<string, SessionAgentOption>();
  for (const member of members) {
    if (member.kind !== 'agent') continue;
    const known = builtinOf(member);
    // Hired from another workspace it is a teammate here, and leads nothing: this workspace has its own.
    const builtin = member.hired ? undefined : known;
    const option: SessionAgentOption = {
      kind: isSeat(member.id) ? 'builtin' : 'workforce',
      ref: member.id, name: member.name, role: member.role === member.name ? null : member.role,
      area: member.area ?? known?.area ?? null,
      ...(builtin ? { builtin: true as const } : {}),
      ...(builtin?.lead ? { lead: true as const } : {}),
    };
    options.set(member.id, option);
    if (builtin) own.set(builtin.kind, option);
  }
  for (const agent of manifestAgents) {
    const ref = manifestAgentRef(agent.id);
    options.set(ref, { kind: 'manifest', ref, name: agent.id, role: agent.role ?? null, area: null });
  }
  // An assignment outlives the roster row it was made from, and is the only trace of a registered agent.
  for (const agent of assigned) {
    if (options.has(agent.agentRef)) continue;
    const known = builtinAgentOf(agent.agentRef);
    // A roster read before or after its seat was filled names the same agent the other way: it is listed once, as the API names it.
    const mine = ownBuiltinOf(agent.agentRef, workspaceId);
    const listed = mine && own.get(mine.kind);
    if (listed && isSeat(listed.ref) !== isSeat(agent.agentRef) && !assigned.some(({ agentRef }) => agentRef === listed.ref)) {
      options.delete(listed.ref);
      options.set(agent.agentRef, { ...listed, kind: agent.agentKind, ref: agent.agentRef });
      continue;
    }
    options.set(agent.agentRef, {
      kind: agent.agentKind, ref: agent.agentRef, name: agent.name ?? figureIdOf(agent.agentRef), role: null, area: known?.area ?? null,
      // Only a seat is this workspace's for sure; a row's id may be one that was hired.
      ...(known && agent.agentKind === 'builtin' ? { builtin: true as const, ...(known.lead ? { lead: true as const } : {}) } : {}),
    });
  }
  const rank = ({ area }: SessionAgentOption) => (area ? AGENT_AREAS.indexOf(area) : AGENT_AREAS.length);
  return [...options.values()].sort((a, b) => rank(a) - rank(b) || Number(!a.lead) - Number(!b.lead) || a.name.localeCompare(b.name));
}

/** What an option is known by for as long as it is listed: one of the workspace's built-in agents is the same one when its ref changes. */
export const optionKey = ({ ref, builtin }: SessionAgentOption): string => (builtin && builtinAgentOf(ref)?.kind) || ref;

/** The option a ref or a figure's id names, also by the other ref of one of the workspace's built-in agents. */
export const optionNamed = (options: readonly SessionAgentOption[], id: string, workspaceId?: WorkspaceId): SessionAgentOption | undefined =>
  options.find(({ ref }) => figureIdOf(ref) === figureIdOf(id))
    ?? options.find((option) => option.builtin && optionKey(option) === ownBuiltinOf(id, workspaceId)?.kind);

/** The picker's groups, in the order they stand. */
export const PICKER_GROUPS = ['leads', 'own', 'specialists'] as const;
export type PickerGroup = (typeof PICKER_GROUPS)[number];

const groupOf = ({ lead, builtin }: SessionAgentOption): PickerGroup => (lead ? 'leads' : builtin ? 'specialists' : 'own');

/** The options by group, each in the order given; a group with nobody is left out. */
export function pickerGroups(options: readonly SessionAgentOption[]): { group: PickerGroup; options: SessionAgentOption[] }[] {
  return PICKER_GROUPS
    .map((group) => ({ group, options: options.filter((option) => groupOf(option) === group) }))
    .filter((group) => group.options.length > 0);
}

/** What each of the workspace's agents is called now, by agent id: an assignment keeps the name it was saved with. */
export const memberNames = (members: readonly TeamRosterMember[]): ReadonlyMap<string, string> =>
  new Map(members.flatMap(({ kind, id, name }) => (kind === 'agent' ? [[id, name] as const] : [])));

/** What each assigned agent is called now, by the ref it is assigned under; the name it was saved with only when no list knows it any more. */
export const assignedNames = (members: readonly TeamRosterMember[], assigned: readonly SessionAgent[], workspaceId?: WorkspaceId): ReadonlyMap<string, string> =>
  new Map(sessionAgentOptions(members, [], assigned, workspaceId).map(({ ref, name }) => [ref, name]));

/** The kinds that join a chat turn and answer it in their own name. */
export const ANSWERS_TURN: ReadonlySet<SessionAgentKind> = new Set<SessionAgentKind>(['workforce', 'builtin']);

/** The areas the workspace gave its own agents, by agent id: what the colour rule cannot know by itself. */
export const memberAreas = (members: readonly TeamRosterMember[]): ReadonlyMap<string, AgentArea> =>
  new Map(members.flatMap(({ id, area }) => (area ? [[id, area] as const] : [])));
