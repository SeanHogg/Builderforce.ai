/**
 * The session's agents a prompt names that have no card among the turn's ("Give it a task" in the World, or an `@name` typed in
 * chat): they answer the turn like an agent with a card, each in its own name.
 *
 * Only the workspace's own agents: a seat has no agent behind it to answer, and the app's agents are handed the prompt by
 * their workforce (`directWorkforce.ts`).
 */
import { MAX_ADDRESSED_AGENTS, mentionsAny } from '@/lib/canvas/agentMentions';
import type { CanvasAgentParticipant } from '@/lib/creationAgentChat';
import { readSessionAgents } from '@/lib/sessionAgents/sessionAssignments';
import type { SessionAgent } from '@/lib/sessionAgentsApi';

/** Those of `assigned` that `request` names and the turn does not have yet. */
export function namedAssignedAgents(request: string, assigned: readonly SessionAgent[], inTurn: readonly CanvasAgentParticipant[]): CanvasAgentParticipant[] {
  const present = new Set(inTurn.map(({ ref }) => ref));
  return assigned
    .filter(({ agentKind, agentRef, name }) => agentKind === 'workforce' && !present.has(agentRef) && mentionsAny(request, [name, agentRef]))
    .slice(0, Math.max(0, MAX_ADDRESSED_AGENTS - inTurn.length))
    .map(({ agentRef, name }) => ({ ref: agentRef, name: name ?? agentRef }));
}

/** {@link namedAssignedAgents} of a session, read now. Rejects when they cannot be read. */
export const readNamedAssignedAgents = async (sessionId: string, request: string, inTurn: readonly CanvasAgentParticipant[]): Promise<CanvasAgentParticipant[]> =>
  namedAssignedAgents(request, await readSessionAgents(sessionId), inTurn);
