import { useCallback, useEffect, useMemo, type ReactElement, type ReactNode } from 'react';
import { placeCalls } from '@builderforce/agent-world';
import {
  WorldNoticeRow, isNotOffered, notOffered, type BoardWorld, type HostRoom, type HostWorldPorts, type InteriorSource, type NotOffered,
  type WorldHostContract, type WorldNotice,
} from '@builderforce/knowledge-graph-view';
import { callPlaceOn, type WorldToolPlaces } from '@/lib/brain/worldToolPlace';
import { useWorldSessions } from '@/lib/canvas/WorldSessionsContext';
import type { CanvasWorldSurfaceProps } from '../CanvasWorldSurface';
import { useLatestRef } from '../hooks/useLatestRef';
import { useWorldWorkforce } from '../../workforce/useWorldWorkforce';
import { useWorldApprovalInbox } from '../useWorldApprovalInbox';
import { useBoardCrew, useBoardOffer } from '../worldBoard/useBoardWorld';
import { useWorldAreas } from '../worldBoard/worldAreas';
import { useCarriedNodes, useCarriedView } from './carriedNodes';
import { useHostWorldNow, useHostWorldPorts, type HostWorldNow } from './hostWorldContext';
import { useFolderOffice } from './useFolderOffice';
import { worldOfBoth } from './worldOfBoth';
import { WorldSessionControls } from './WorldSessionControls';

const NO_PLACES: BoardWorld['places'] = [];
const NONE_PRIVATE: BoardWorld['privateIds'] = new Set();
const NO_TOOL_PLACES: WorldToolPlaces = { appNodeIds: [], terminal: false };
const NO_SESSION = notOffered('noSession');
const CONTROLS = <WorldSessionControls />;

/** What `CanvasWorldSurface` takes, where there is always a board: what is the World's own has to be given. */
export type HostedWorldSurfaceProps = Omit<CanvasWorldSurfaceProps, 'room' | 'roomDesigner' | 'editing' | 'interior'> & {
  room: HostRoom;
  roomDesigner: ReactElement;
  editing: WorldHostContract['editing'];
  interior: InteriorSource;
};

/**
 * The board's World where the host draws it: the same props `CanvasWorldSurface` takes, through the same hooks, handed to the host
 * instead of to a World of the canvas's own. What the host shows of the canvas (an opened object, the Room design tab, the session's
 * agents and controls) is drawn from here into the host's panels, so it keeps the canvas's state and colours.
 */
export function HostedWorldSurface(props: HostedWorldSurfaceProps) {
  const ports = useHostWorldPorts();
  const now = useHostWorldNow();
  return ports && now ? <Publisher {...props} ports={ports} now={now} /> : null;
}

/** The node itself where it is carried, or why there is none. */
const nodeOf = <Shown extends ReactElement | string>(value: Shown | NotOffered): ReactNode => (isNotOffered(value) ? null : value);
/** What the host gets of it: the place it is carried to, which stays the same one while the node in it changes. */
const placed = <Shown,>(value: Shown | NotOffered, place: ReactElement | undefined): Shown | ReactElement | NotOffered => (isNotOffered(value) ? value : place ?? value);
const reviewName = ({ id }: WorldNotice) => `review:${id}`;

function Publisher({ ports, now, projectId, sessionId, canRun, workforceKey, workforceCard, agentsRequest, objectView, places = NO_PLACES, privatePlaces = NONE_PRIVATE, editing, interior, room, roomDesigner, toolPlaces = NO_TOOL_PLACES, onPlace, onClosePlace, occupants, selfId, userSaid, session }: HostedWorldSurfaceProps & { ports: HostWorldPorts; now: HostWorldNow }) {
  const { publish, office } = ports;
  const workforce = useWorldWorkforce(workforceKey, sessionId, agentsRequest?.agentId, canRun, workforceCard);
  // Where a call of the host's runs is worked at: by the same rule as the canvas's own (`worldToolPlace`).
  const placeOf = useMemo(() => callPlaceOn(toolPlaces), [toolPlaces]);
  const world = useMemo(() => worldOfBoth(placeCalls(now.world, placeOf), workforce.world), [now.world, placeOf, workforce.world]);
  const { bindings, crew, people } = useBoardCrew(world, { occupants, selfId, userSaid, sessionId, design: room.design });
  const { worldState, onAnswer } = useWorldApprovalInbox(useMemo(() => ({ worldState: crew, onAnswer: workforce.onAnswer }), [crew, workforce.onAnswer]));
  // The host keeps the log of its own runs; each look at it is the whole log.
  const log = useMemo(() => ({ get: () => now.log, subscribe: () => () => undefined }), [now.log]);
  // The person's sessions and the product's towns, from the same lists as on the web (`HostedWorldGround`).
  const onGround = useWorldSessions(sessionId ?? null) ?? NO_SESSION, standing = useWorldAreas().towns ?? NO_SESSION;
  const { contract: offer, rewind } = useBoardOffer({
    onShow: true, projectId, room, roomTab: roomDesigner, editing, interior, people: people ?? NO_SESSION, controls: CONTROLS, sessions: onGround, towns: standing, crew, canRun, agentsRequest,
    workforce: workforce.controls, log, bindings, placeOf,
  });

  const { editing: arranging, people: present, interior: inside, room: hq, recorded, sessionAgents, roomTab, controls, sessions, towns, build, notices } = offer;
  const folder = useFolderOffice(office);
  const carried = useCarriedNodes<string>({
    sessionAgents: nodeOf(sessionAgents),
    roomTab: isNotOffered(roomTab) ? null : <>{folder.tab && <div className="aw-rd-notices"><WorldNoticeRow notice={folder.tab} /></div>}{roomTab}</>,
    controls: nodeOf(controls),
    sessionDetails: session?.details,
    sessionTools: session?.tools,
    sessionShare: session?.share,
    ...Object.fromEntries(notices.flatMap((notice) => (notice.review ? [[reviewName(notice), notice.review.body] as const] : []))),
  });
  const view = useCarriedView(objectView);
  const at = carried.places;
  const told = useMemo(() => {
    const ofBoard = notices.map((notice) => (notice.review ? { ...notice, review: { ...notice.review, body: at[reviewName(notice)] ?? notice.review.body } } : notice));
    return folder.world ? [...ofBoard, folder.world] : ofBoard;
  }, [at, folder.world, notices]);
  // By what the host draws, so a tab drawn anew in its place is no new contract.
  const tab = placed(roomTab, at.roomTab), agents = placed(sessionAgents, at.sessionAgents), header = placed(controls, at.controls);
  const contract = useMemo<WorldHostContract>(() => ({ editing: arranging, people: present, interior: inside, room: hq, roomTab: tab, recorded, sessionAgents: agents, controls: header, sessions, towns, build, notices: told }),
    [arranging, sessions, towns, build, present, inside, hq, tab, recorded, agents, header, told]);

  // The session in the host's World: its name, and what stands behind it drawn from here.
  const name = session?.name, views = session?.views, details = at.sessionDetails, tools = at.sessionTools, share = at.sessionShare;
  const open = useMemo(() => (name === undefined ? undefined : { name, ...(details && { details }), ...(tools && { tools }), ...(share && { share }), ...(views && { views }) }), [name, details, tools, share, views]);
  // One function each for good, so only what the World shows makes a new publication.
  const latest = useLatestRef({ onPlace, onClosePlace, onAnswer });
  const openPlace = useCallback((id: string) => latest.current.onPlace?.(id), [latest]);
  const close = useCallback(() => latest.current.onClosePlace?.(), [latest]);
  const answer = useCallback<BoardWorld['onAnswer']>(async (decision) => { await latest.current.onAnswer(decision); }, [latest]);
  const published = useMemo<BoardWorld>(() => ({ contract, worldState, onAnswer: answer, rewind, places, privateIds: privatePlaces, onPlace: openPlace, close, objectView: view.view, agentsRequest, ...(open && { session: open }) }),
    [contract, worldState, answer, rewind, places, privatePlaces, openPlace, close, view.view, agentsRequest, open]);
  useEffect(() => { publish(published); }, [publish, published]);
  // The board went: its host says so, and offers nothing of it.
  useEffect(() => () => publish(null), [publish]);
  return <>{carried.portals}{view.portals}</>;
}
