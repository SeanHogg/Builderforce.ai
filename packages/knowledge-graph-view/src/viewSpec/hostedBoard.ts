/**
 * A BOARD IN A WORLD ITS HOST DRAWS (the editor's Agent World, whose World also holds its project pages, its changes and its own
 * runs). The board is the same canvas as on the web; everything it computed for its World is handed to the host (`publish`).
 */

import type { DragEventHandler, PointerEventHandler, RefObject } from 'react';
import type { RoomDesignerPorts } from '../roomDesigner/roomDesignerTypes';
import type { AgentWorldCopy, AgentWorldRow, AgentWorldSurfaceProps } from './agentWorldTypes';
import type { WorldBuild } from './build/worldBuild';
import type { ObjectViewModel } from './objectViewModel';
import type { WorldSession } from './useSessionDetails';
import { absenceText, notOffered, type WorldAbsence, type WorldHostContract } from './worldHostContract';
import type { WorldNoticeAction } from './worldNotices';
import type { WorldSessions } from './sessions/worldSessions';
import type { GroundTab } from './systems/useGroundTools';
import type { WorldTown } from './worldTowns';

/** Somebody asked for the agents, or (`tab`) for what waits for a person's answer, All sessions or a tool of the ground. A new `nonce` (`nextAsk`) asks again. */
export interface WorldAgentsRequest {
  agentId?: string | undefined;
  tab?: 'needsYou' | 'sessions' | GroundTab | undefined;
  nonce: number;
}

export interface BoardWorld {
  /** Everything the World is: the host adds no capability of its own. The office is the session's room object, as on the web. */
  contract: WorldHostContract;
  /** The host's agents and the session's, each where it stands (a call at the place it works at), with what the session asks a person. */
  worldState: NonNullable<AgentWorldSurfaceProps['worldState']>;
  /** Answers what the session asks. The host answers its own runs first. */
  onAnswer: NonNullable<AgentWorldSurfaceProps['onAnswer']>;
  /** The World as it was. */
  rewind: NonNullable<AgentWorldSurfaceProps['rewind']>;
  /** The open session: its name, its details for the left panel and its tools for the World's foot. */
  session?: WorldSession;
  places: readonly AgentWorldRow[];
  /** The places whose name is confidential or restricted: an exported World goes without it. */
  privateIds: ReadonlySet<string>;
  onPlace: (id: string) => void;
  /** Closes what the board has open in the object panel. */
  close: () => void;
  objectView: ObjectViewModel | undefined;
  agentsRequest: WorldAgentsRequest | undefined;
}

/** What the board needs of the element its World stands in: its size, the pointer over it, and what is dropped on it. */
export interface BoardBox {
  ref: RefObject<HTMLDivElement | null>;
  onPointerMove: PointerEventHandler<HTMLElement>;
  onPointerLeave: PointerEventHandler<HTMLElement>;
  onDragEnter: DragEventHandler<HTMLElement>;
  onDragLeave: DragEventHandler<HTMLElement>;
  onDragOver: DragEventHandler<HTMLElement>;
  onDrop: DragEventHandler<HTMLElement>;
}

/** What the host adds to the session's office. The office itself is read and saved by the board alone. */
export interface HostOffice {
  /** Files that leave and enter through the host's own dialogs. */
  files: Required<Pick<RoomDesignerPorts, 'download' | 'openDesign' | 'saveFile'>>;
  /** Whether a piece can be given to this agent of the host: false for one that is gone with its one task. */
  keepsAPlace: (agentId: string) => boolean;
  /** What an earlier version kept in the opened folder, or null when it kept nothing. Only ever read: the person decides what is done with it. */
  readFolder: () => Promise<FolderOffice | null>;
  /** The person decided on this folder's office: it is not offered by itself again, in any session. */
  settleFolder: () => Promise<void>;
}

/** One office the folder can give. `office`: its file; `withEdits`: that with the changes that were never saved into it; `before`: the older one beside it. */
export interface FolderOfficeChoice {
  kind: 'office' | 'withEdits' | 'before';
  /** A file's content: it is checked before anything is done with it. */
  design: unknown;
}

/** What an earlier version kept in the opened folder. */
export interface FolderOffice {
  choices: readonly FolderOfficeChoice[];
  /** The files that are there and could not be read, each with why. */
  unread: readonly { file: string; reason: string }[];
  /** The person decided on it before: it is offered only where they look for it. */
  settled: boolean;
}

/** What stands in the host's World whether or not a session's board is up: everybody's towns, the person's sessions, and the way between them. */
export interface WorldGround {
  /** Null while they are not read, or cannot be. */
  sessions: WorldSessions | null;
  towns: readonly WorldTown[];
  /** Where the workspace has things, and Build while it is on. */
  build: WorldBuild;
  /** The bar over the whole World, the same as on the web, while no board is drawn: a session's own stands there with one. */
  bar?: Pick<AgentWorldSurfaceProps, 'tools' | 'viewsPlace' | 'onSearchReady'>;
  /** What that bar asked the World's panel for. */
  agentsRequest?: WorldAgentsRequest;
  /** The places every World has, for while no board's own stand: a press opens one in a session. */
  whole?: Required<Pick<AgentWorldSurfaceProps, 'places' | 'onPlace'>>;
  /** The header's areas, and where the person is: the same record the web's menu writes. */
  flight: Pick<AgentWorldSurfaceProps, 'stages' | 'onStage' | 'visit' | 'onVisited' | 'spot' | 'onVisit' | 'onLeftTown'>;
}

/** An agent of the session, by its id there. */
export interface NamedAgent {
  ref: string;
  kind: string;
}

/** The host's half that never changes while its World is open. */
export interface HostWorldPorts {
  office: HostOffice;
  publish: (world: BoardWorld | null) => void;
  setGround: (ground: WorldGround | null) => void;
  setBox: (box: BoardBox | null) => void;
  /** A conversation opens where the host keeps them, a Brain object's or the session's own: there is no chat in the World. */
  openChat: (objectId?: string) => void;
  /** The session this board is of was deleted: whoever is in it is in the whole World from now on. */
  onGone: (sessionId: string) => void;
  /**
   * What a person asks Brain from the World goes to the host's chat, where its answer, its approvals and its limits are seen: sent, or
   * (`draft`) left in the chat's composer for them to finish. `agent`: the agent the text names, who joins that chat to answer it. Without a prompt the host shows its chats.
   */
  askBrain: (prompt?: string, draft?: boolean, agent?: NamedAgent) => void;
}

/** How far the host's board is, and why there is none yet. `ready`: it is being drawn and has not published. */
const BOARD_ABSENCE = {
  none: 'noSession', connecting: 'connecting', ready: 'connecting', failed: 'unreachable', signedOut: 'signedOut', crashed: 'failed',
} as const satisfies Readonly<Record<string, WorldAbsence>>;
export type BoardPhase = keyof typeof BOARD_ABSENCE;
/** The phases the person can do something about (try again, sign in): the host says what, or it does not compile. */
type StuckPhase = 'failed' | 'signedOut';
export type BoardState =
  | { phase: Exclude<BoardPhase, StuckPhase> }
  /** `text`: what the host knows better than the words for its phase. */
  | { phase: StuckPhase; text?: string; action: Pick<WorldNoticeAction, 'label' | 'run'> };

const NOTHING: WorldHostContract['notices'] = [];

/**
 * The host's whole contract: its board's, or for each capability why there is no board, and what can be done about that. The sessions
 * and the towns need no board: what the `ground` has of them is offered without one.
 */
export function hostedWorldContract(board: BoardWorld | null, state: BoardState, copy: Partial<AgentWorldCopy> = {}, ground: WorldGround | null = null): WorldHostContract {
  if (board) return board.contract;
  const reason = BOARD_ABSENCE[state.phase];
  const absent = notOffered(reason);
  const notices = 'action' in state
    ? [{ id: 'board', tone: 'problem' as const, text: state.text ?? absenceText(reason, copy), actions: [{ id: state.phase, ...state.action }] }] : NOTHING;
  return {
    editing: absent, people: absent, interior: absent, room: absent, roomTab: absent, recorded: absent, sessionAgents: absent, controls: absent,
    sessions: ground?.sessions ?? absent, towns: ground?.towns ?? absent, build: ground?.build ?? absent, notices,
  };
}

/** Why a place of the ground (`WorldGround.whole`) cannot be opened now: it opens in a session, so the sessions have to be read. Null when it can. */
export function groundPlaceAbsence({ phase }: Pick<BoardState, 'phase'>,{ sessions }: Pick<WorldGround, 'sessions'>): WorldAbsence | null {
  if (phase === 'crashed') return BOARD_ABSENCE.crashed;
  if (sessions) return null;
  return phase === 'failed' ? BOARD_ABSENCE.failed : BOARD_ABSENCE.connecting;
}

/** The host's pages, then the board's places. What both have on the same landmark is the host's; an object on the ground always stands. */
export function placesOfBoth<Row extends AgentWorldRow>(pages: readonly Row[], board: Pick<BoardWorld, 'places' | 'privateIds'>): (Row | AgentWorldRow & { private?: true })[] {
  const ids = new Set(pages.map(({ id }) => id));
  const landmarks = new Set(pages.flatMap(({ landmark }) => landmark ?? []));
  const more = board.places.filter((row) => !ids.has(row.id) && (row.object || !row.landmark || !landmarks.has(row.landmark)));
  return [...pages, ...more.map((row) => (board.privateIds.has(row.id) ? { ...row, private: true as const } : row))];
}
