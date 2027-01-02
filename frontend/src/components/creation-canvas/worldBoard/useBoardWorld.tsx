import { useMemo, type ReactNode } from 'react';
import { foldProtocol, initialWorld, type WorldState } from '@builderforce/agent-world';
import { isNotOffered, notOffered, type WorldAbsence, type WorldAgentsRequest, type WorldHostContract, type WorldRoom } from '@builderforce/knowledge-graph-view';
import type { WorldRewindInput } from '@/lib/brain/useWorldRewind';
import { SessionAgentsTab } from '../agents/SessionAgentsTab';
import { useSessionAgentWorld } from '../agents/useSessionAgentWorld';
import { useCanvasBoardBridge } from '../canvasBoardBridge';
import { worldPeople, type RoomSeat } from '../stage/worldPeople';
import { useWorldBindings } from '../useWorldBindings';
import { useWorldReplay } from '../useWorldReplay';
import { useWorldBuild } from '../worldBuild/useWorldBuild';
import { useBoardNotices } from './boardNotices';

const VIEW_ONLY = notOffered('viewOnly');

/**
 * WHAT A BOARD GIVES THE WORLD IT STANDS IN, whoever draws that World: the web canvas (`CanvasWorldSurface`) and a host that draws it
 * itself (`HostedWorldSurface`) both take it from these two hooks.
 */

interface BoardSeats {
  occupants: readonly RoomSeat[] | undefined;
  selfId: string | null | undefined;
  /** What the viewer last sent: a brief bubble over their figure. */
  userSaid: string | undefined;
  sessionId: string | undefined;
  /** The room whose pieces people and agents stand at. */
  design: WorldRoom['design'] | undefined;
}

/** Who is in the World: the agents it already has, the seats of the room, the session's own agents, and the people. */
export function useBoardCrew(already: WorldState | undefined, { occupants, selfId, userSaid, sessionId, design }: BoardSeats) {
  const people = useMemo(() => worldPeople(occupants, selfId, userSaid), [occupants, selfId, userSaid]);
  const roster = useMemo(() => {
    let state = already ?? initialWorld();
    const here = new Set(state.agents.map(({ id }) => id));
    for (const seat of occupants ?? []) {
      if (seat.kind !== 'agent') continue;
      const ref = seat.userId.replace(/^agent:/, '');
      if (here.has(ref) || here.has(seat.userId)) continue;
      here.add(ref);
      state = foldProtocol(state, { type: 'agent.joined', agentId: ref, role: seat.displayName || ref, source: 'workforce' }, { seq: 0, ts: 0 });
    }
    return state;
  }, [already, occupants]);
  // The session's assigned agents, each at the object its run is working on.
  const assigned = useSessionAgentWorld(roster);
  // Agents and people stand at what the active room design binds to them, now and in the past.
  return useWorldBindings(design, assigned, people, sessionId);
}

/** What only the caller knows: it gives each of these, or says why there is none. */
type Given = Pick<WorldHostContract, 'room' | 'roomTab' | 'editing' | 'interior' | 'people' | 'controls' | 'sessions' | 'towns'>;
interface BoardOffer extends Given, Pick<WorldRewindInput, 'log' | 'bindings' | 'placeOf'> {
  projectId: number | null;
  crew: WorldState;
  canRun: boolean | undefined;
  agentsRequest: WorldAgentsRequest | undefined;
  workforce: ReactNode;
  /** This is the World a person looks at, and the page's or the host's own: it is the one that is built on (`useWorldBuild`). */
  onShow: boolean;
}

/** What the board offers, each capability or why it is not there, what it has to tell, and the World as it was. */
export function useBoardOffer({ onShow, projectId, room, roomTab, editing, interior, people, controls, sessions, towns, crew, canRun, agentsRequest, workforce, log, bindings, placeOf }: BoardOffer) {
  const board = useCanvasBoardBridge();
  const notices = useBoardNotices();
  const { rewind, recorded } = useWorldReplay({ projectId, log, roster: crew, bindings, placeOf });
  // Nothing recorded to read: a draft kept on this device, or no board at all.
  const noBoard: WorldAbsence = board ? 'draft' : 'noSession';
  const offer = useMemo(() => ({
    room, editing, people, interior, controls, sessions, towns, notices,
    recorded: recorded ?? notOffered(noBoard),
    sessionAgents: board ? <SessionAgentsTab board={board} focus={agentsRequest} canRun={canRun !== false} workforce={workforce} /> : notOffered('noSession'),
  }), [room, editing, people, interior, controls, sessions, towns, notices, recorded, noBoard, board, agentsRequest, canRun, workforce]);
  // Whoever may not change the room has nothing to design it with.
  const noTab = isNotOffered(room) ? room : room.onChange ? null : VIEW_ONLY;
  const build = useWorldBuild(isNotOffered(sessions) ? null : sessions, onShow);
  // Apart from the rest: a tab drawn anew, or a step of Build, makes nothing else of the offer new.
  const contract = useMemo<WorldHostContract>(() => ({ ...offer, build, roomTab: noTab ?? roomTab }), [offer, build, noTab, roomTab]);
  return { contract, rewind };
}
