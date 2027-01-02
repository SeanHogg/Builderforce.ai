/*
 * No `'use client'`: a hook, imported only by the World page's `WholeWorld` and by the ground of a host's World (`HostedWorldGround`).
 */
import { useCallback, useMemo } from 'react';
import { isManaged, type AgentWorldSurfaceProps } from '@builderforce/knowledge-graph-view';
import { askForBoardPlace } from '@/lib/canvas/boardPlaceAsked';
import { useWorldSessions } from '@/lib/canvas/WorldSessionsContext';
import { useEveryWorldPlaces } from '../stage/everyWorldPlaces';

interface WholeWorldPlacesOptions {
  /** The session that is entered while its board is still on its way. */
  sessionId?: string | undefined;
  /** As `useEveryWorldPlaces` has it. */
  chatBeside?: boolean;
}

/**
 * The places of the World with no board open: the ones a board's World has too. Each reads a session, so a press on one opens it in the
 * session that is entered, else goes to the session made last and opens it there; with no session yet, a new one is begun.
 */
export function useWholeWorldPlaces({ sessionId, chatBeside }: WholeWorldPlacesOptions = {}): Required<Pick<AgentWorldSurfaceProps, 'places' | 'onPlace'>> {
  const { surfaces, docks } = useEveryWorldPlaces('room', chatBeside);
  const places = useMemo(() => [...surfaces, ...docks].map(({ id, title, landmark }) => ({ id, title, landmark })), [docks, surfaces]);
  const sessions = useWorldSessions(null);
  const onPlace = useCallback((placeId: string) => {
    if (sessionId !== undefined) { askForBoardPlace(sessionId, placeId); return; }
    if (!sessions) return;
    const last = sessions.list.reduce<(typeof sessions.list)[number] | null>((latest, session) => (latest && latest.createdAt >= session.createdAt ? latest : session), null);
    if (last) {
      // Entering forgets what was asked before, so it comes first.
      sessions.enter(last.id);
      askForBoardPlace(last.id, placeId);
    } else if (isManaged(sessions)) sessions.manage.desk.start({ kind: 'name' });
  }, [sessionId, sessions]);
  return useMemo(() => ({ places, onPlace }), [onPlace, places]);
}
