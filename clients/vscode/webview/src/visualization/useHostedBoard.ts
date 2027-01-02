import { useCallback, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { AskDecision, ReplayLog, WorldState } from '@builderforce/agent-world';
import { placesOfBoth, type AgentWorldSurfaceProps, type BoardBox, type BoardState, type BoardWorld, type HostWorldPorts, type WorldGround } from '@builderforce/knowledge-graph-view';
import type { InitData } from '../bridge/vscodeBridge';
import { post } from '../bridge/bridgeTransport';
import { hostOffice } from './hostOffice';
import { inPanelScope } from './useAgentWorld';
import { useGroundPlaces, type GroundHalf } from './useGroundPlaces';
import type { WorldPlaceRow } from './worldPlaceRows';

export type BoardSession = NonNullable<InitData['session']>;

/** What the editor hands the session's board (`WorldPlacePorts.Board`), which hands its World back through `ports`. */
export interface HostedBoardProps {
  init: InitData;
  session: Pick<BoardSession, 'id' | 'durable' | 'focusId' | 'focusRequest' | 'query'> | undefined;
  ports: HostWorldPorts;
  world: WorldState;
  log: ReplayLog;
  /** How far the board is, and what the person can do where it is not coming by itself. */
  onState: (state: BoardState) => void;
}

const NO_BOARD: BoardState = { phase: 'none' };
const showChats = () => post('agentWorld.place', { kind: 'chats' });

/** What the session's board has given this World so far, and the ports it gives it through. */
export function useHostedBoard(session: HostedBoardProps['session']) {
  const [board, publish] = useState<BoardWorld | null>(null);
  const [box, setBox] = useState<BoardBox | null>(null);
  const [ground, setGround] = useState<WorldGround | null>(null);
  const [state, onState] = useState<BoardState>(NO_BOARD);
  const now = useRef(session);
  // Before the effects of the board, which may open its chat as soon as it stands.
  useLayoutEffect(() => { now.current = session; }, [session]);
  const ports = useMemo<HostWorldPorts>(() => ({
    publish, setBox, setGround, office: hostOffice,
    onGone: (sessionId) => post('session.gone', { sessionId }),
    // A board on this device alone has no session to open by its id: its conversations are the World's Chats.
    openChat: (focusId) => {
      const opened = now.current;
      if (opened && opened.durable !== false) post('agentWorld.openRecord', { canvasOf: opened.id, ...(focusId === undefined ? { chat: true } : { focusId }) });
      else showChats();
    },
    askBrain: (prompt, draft, agent) => {
      if (!prompt) { showChats(); return; }
      const asked = now.current;
      post('agentWorld.ask', { text: prompt, send: !draft, ...(asked && asked.durable !== false ? { canvasOf: asked.id } : {}), ...(agent && { agent }) });
    },
  }), []);
  return { board, box, ground, state, onState, ports };
}

/** A chat-scoped World as it was: without the editor's other chats, and with everybody the session brings. */
export function scopedRewind<W extends ReturnType<BoardWorld['rewind']>>(world: W, chatId: number | null): W {
  if (chatId === null) return world;
  const here = ({ agentId }: { agentId: string }) => inPanelScope(agentId, chatId) || !inPanelScope(agentId, null);
  return {
    ...world,
    agents: world.agents.filter(({ id }) => here({ agentId: id })),
    asks: world.asks.filter(here),
    ...(world.files ? { files: world.files.filter(here) } : {}),
    ...(world.pauses ? { pauses: world.pauses.filter(here) } : {}),
  };
}

interface HostHalf {
  pages: readonly WorldPlaceRow[];
  /** The pages with the session's objects as this host read them: what stands while there is no board. */
  places: readonly WorldPlaceRow[];
  onPlace: (id: string) => void;
  closeObject: () => void;
  objectView: AgentWorldSurfaceProps['objectView'];
  worldState: BoardWorld['worldState'];
  rewind: BoardWorld['rewind'];
  /** Answers one of the editor's own asks; false when the ask is not one of them. */
  answer: (decision: AskDecision) => Promise<boolean>;
}

const NO_GROUND: GroundHalf = { ground: null, state: NO_BOARD, copy: {} };

/**
 * The editor's World with the session's board in it, or (`under`) the places every World has while there is none. One thing is open at a
 * time: opening a place of one closes what the other has open.
 */
export function useWorldOfBoth(board: BoardWorld | null, host: HostHalf, under: GroundHalf = NO_GROUND) {
  const { pages, places: read, onPlace: openPage, closeObject, objectView, answer } = host;
  const without = useGroundPlaces(pages, read, under);
  const { open: openOnGround } = without;
  const places = useMemo<readonly WorldPlaceRow[]>(() => (board ? placesOfBoth(pages, board) : without.places), [board, pages, without.places]);
  const onPlace = useCallback((id: string) => {
    if (board && !pages.some((page) => page.id === id)) { closeObject(); board.onPlace(id); return; }
    if (!board && openOnGround(id)) { closeObject(); return; }
    board?.close();
    openPage(id);
  }, [board, pages, closeObject, openOnGround, openPage]);
  const onAnswer = useCallback(async (decision: AskDecision) => { if (!await answer(decision)) await board?.onAnswer(decision); }, [answer, board]);
  return {
    places, onPlace, onAnswer,
    worldState: board?.worldState ?? host.worldState,
    rewind: board?.rewind ?? host.rewind,
    objectView: objectView ?? (board ? board.objectView : without.objectView),
  };
}
