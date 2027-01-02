/**
 * Whom a piece of the room can belong to, from the workspace's own lists: its people and agents (the team roster, and the agents the
 * session has work for), its upcoming meetings and its sessions. One list that cannot be read leaves the others usable.
 */
import { getStoredTenant } from '@/lib/auth';
import { getTeamRoster } from '@/lib/kernel/kernelApi';
import { meetingsApi } from '@/lib/meetingsApi';
import { creationSessionsApi } from '@/lib/builderforceApi';
import { recordedFailure } from '@/lib/reportError';
import type { SessionNamer } from '@/lib/useSessionName';
import { getOrSetClientCached } from '@/infrastructure/http/readThrough';
import type { RoomBindingLists } from '@builderforce/knowledge-graph-view/room-designer';
import { figureIdOf, sessionAgentOptions } from './sessionAgentRoster';
import { readSessionAgents } from './sessionAssignments';

/** Picking one piece after another asks once. */
const REUSED_MS = 60_000;

export interface RoomBindingSource {
  /** The saved session; null for a draft on this device, which has no assignments. */
  sessionId: string | null;
  /** The session app's own agents. */
  manifestAgents: readonly { id: string; role?: string | null }[];
  /** What a session is called on screen (`useSessionName`). */
  sessionName: SessionNamer;
}

export async function loadRoomBindingLists({ sessionId, manifestAgents, sessionName }: RoomBindingSource): Promise<RoomBindingLists> {
  // One workspace's people and meetings are never offered in another: a switch does not always reload the page.
  const tenant = getStoredTenant()?.id ?? 'none';
  const read = <T>(what: string, load: () => Promise<T>): Promise<T | null> =>
    getOrSetClientCached(`room-bindings:${tenant}:${what}`, load, { ttlMs: REUSED_MS }).catch(recordedFailure(`Reading the ${what} a piece can belong to`, null));
  const [team, assigned, meetings, sessions] = await Promise.all([
    read('team', getTeamRoster),
    sessionId === null ? [] : read(`agents of ${sessionId}`, () => readSessionAgents(sessionId)),
    read('meetings', () => meetingsApi.list({ scope: 'upcoming' })),
    read('sessions', () => creationSessionsApi.list()),
  ]);
  return {
    choices: {
      person: (team ?? []).filter((member) => member.kind === 'human').map(({ id, name }) => ({ id, name })),
      // By the id its figure has in the World, which is what stands at the piece.
      agent: sessionAgentOptions(team ?? [], manifestAgents, assigned ?? [], getStoredTenant()?.id).map(({ ref, name }) => ({ id: figureIdOf(ref), name })),
      meeting: (meetings?.meetings ?? []).map(({ meeting }) => ({ id: meeting.id, name: meeting.title })),
      session: (sessions?.sessions ?? []).map(({ id, title }) => ({ id, name: sessionName(title) })),
    },
    incomplete: !team || !assigned || !meetings || !sessions,
  };
}
