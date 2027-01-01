/*
 * No `'use client'`: imported only from inside the `CreationCanvas` client boundary.
 */
import { createContext, useContext, useMemo, useState, type ReactNode } from 'react';
import { boardOriginIn, FIELD_ORIGIN, type BoardOrigin } from '@builderforce/knowledge-graph-view';
import type { BoardExtent, SessionAreaRect } from '@builderforce/creation-canvas-contract';
import { useSessionOnGround } from '@/lib/canvas/WorldSessionsContext';

/** Where a board's objects stand in the World: its origin, and its session's area. */
export interface BoardPlace {
  origin: BoardOrigin;
  /** Null: the World has no session areas, and the board stands on the field east of the HQ. */
  area: SessionAreaRect | null;
}

export const FIELD_PLACE: BoardPlace = { origin: FIELD_ORIGIN, area: null };

const Context = createContext<BoardPlace>(FIELD_PLACE);

/** Everything that turns board px into ground, or back, reads the place from here. */
export const useBoardPlace = (): BoardPlace => useContext(Context);

/** Puts the board in its session's area. The objects' first corner is taken once: later edits never move the ground under them. */
export function BoardPlaceProvider({ sessionId, children }: { sessionId: string | undefined; children: ReactNode }) {
  const session = useSessionOnGround(sessionId);
  const [corners] = useState(() => new Map<string, BoardExtent | null>());
  const area = session?.stand.on === 'ground' ? session.stand.area : null;
  if (session && !corners.has(session.id)) corners.set(session.id, session.extent);
  const corner = session ? corners.get(session.id) ?? null : null;
  const place = useMemo<BoardPlace>(() => (area ? { origin: boardOriginIn(area, corner), area } : FIELD_PLACE),
    // By its numbers: the list is laid out anew with every read.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [area?.x, area?.y, area?.w, area?.h, corner]);
  return <Context.Provider value={place}>{children}</Context.Provider>;
}
