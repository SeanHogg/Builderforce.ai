/**
 * The session's agents a prompt names that have no card among the turn's ("Give it a task" in the World, or an `@name` typed in
 * chat): they answer the turn like an agent with a card, each in its own name.
 *
 * The workspace's own agents and its built-in seats, known by their id and named as the workspace names them now. Where two have
 * the name, the prompt names both and both answer, as with two cards (`mentionedBoardAgents`). One agent is
 * asked once, also when its card names its row and its job here names its seat. The app's agents are handed the
 * prompt by their workforce (`directWorkforce.ts`).
 */
import { getStoredTenant } from '@/lib/auth';
import { MAX_ADDRESSED_AGENTS, mentionsAny } from '@/lib/canvas/agentMentions';
import type { CanvasAgentParticipant } from '@/lib/creationAgentChat';
import type { TeamRosterMember } from '@/lib/kernel/kernelApi';
import { recordedFailure } from '@/lib/reportError';
import { agentIdentities, ANSWERS_TURN, assignedNames, type WorkspaceId } from '@/lib/sessionAgents/sessionAgentRoster';
import { readSessionAgents } from '@/lib/sessionAgents/sessionAssignments';
import type { SessionAgent } from '@/lib/sessionAgentsApi';
import { readTeamRoster } from '@/lib/team/useTeamRoster';

/** Those of `assigned` that `request` names and the turn does not have yet. */
export function namedAssignedAgents(
  request: string, assigned: readonly SessionAgent[], inTurn: readonly CanvasAgentParticipant[], members: readonly TeamRosterMember[] = [],
  workspaceId?: WorkspaceId,
): CanvasAgentParticipant[] {
  const identityOf = agentIdentities(members, workspaceId);
  const present = new Set(inTurn.map(({ ref }) => identityOf(ref)));
  const names = assignedNames(members, assigned, workspaceId);
  return assigned
    .filter(({ agentKind, agentRef }) => ANSWERS_TURN.has(agentKind) && !present.has(identityOf(agentRef)) && mentionsAny(request, [names.get(agentRef), agentRef]))
    .slice(0, Math.max(0, MAX_ADDRESSED_AGENTS - inTurn.length))
    .map(({ agentKind, agentRef }) => ({ ref: agentRef, name: names.get(agentRef) ?? agentRef, ...(agentKind === 'builtin' && { kind: agentKind }) }));
}

/**
 * {@link namedAssignedAgents} of a session, read now. Rejects when they cannot be read; a team that cannot be read leaves the
 * names the assignments were saved with.
 */
export async function readNamedAssignedAgents(sessionId: string, request: string, inTurn: readonly CanvasAgentParticipant[]): Promise<CanvasAgentParticipant[]> {
  const [assigned, members] = await Promise.all([
    readSessionAgents(sessionId),
    readTeamRoster().catch(recordedFailure<TeamRosterMember[]>('Reading the team roster', [])),
  ]);
  return namedAssignedAgents(request, assigned, inTurn, members, getStoredTenant()?.id);
}
