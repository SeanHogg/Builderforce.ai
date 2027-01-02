/*
 * No `'use client'`: imported only from inside the `CreationCanvas` client boundary.
 */
import { createContext, useContext, useMemo, type ReactNode } from 'react';
import { boardOriginIn, FIELD_ORIGIN, offGroundArea, type BoardOrigin } from '@builderforce/knowledge-graph-view';
import { boardExtentOf, sessionMarksOf, type BoardExtent, type SessionAreaRect, type SessionMark } from '@builderforce/creation-canvas-contract';
import { useOpenSession } from '@/lib/canvas/WorldSessionsContext';
import { canvasNodeDimensions } from '../creationCanvasLayout';
import type { CreationFlowNode } from '../CreationNode';

/** Where a board's objects stand in the World: its origin, and its session's area. */
export interface BoardPlace {
  origin: BoardOrigin;
  /** Null: the World has no session areas, and the board stands on the field east of the HQ. */
  area: SessionAreaRect | null;
  /** Nobody placed that area: the camera goes along when the rule lays it somewhere else. */
  auto: boolean;
  /** False while the sessions are read and the board is measured: the board may still stand somewhere else in a moment. */
  known: boolean;
}

export const FIELD_PLACE: BoardPlace = { origin: FIELD_ORIGIN, area: null, auto: false, known: true };
const UNKNOWN_PLACE: BoardPlace = { ...FIELD_PLACE, known: false };
const NOWHERE: SessionAreaRect = { x: 0, y: 0, w: 0, h: 0 };
const NO_EXTENT = { minX: null, minY: null, maxX: null, maxY: null };

const Context = createContext<BoardPlace>(FIELD_PLACE);

/** Everything that turns board px into ground, or back, reads the place from here. */
export const useBoardPlace = (): BoardPlace => useContext(Context);

/** The box round all of a board's objects with their own sizes, px; null for an empty board. By its numbers, so it is new only when they are. */
export function useBoardExtent(nodes: readonly CreationFlowNode[]): BoardExtent | null {
  const { minX, minY, maxX, maxY } = boardExtentOf(nodes.filter((node) => node.position).map((node) => ({ ...node.position, ...canvasNodeDimensions(node) }))) ?? NO_EXTENT;
  return useMemo(() => (minX === null || minY === null || maxX === null || maxY === null ? null : { minX, minY, maxX, maxY }), [minX, minY, maxX, maxY]);
}

/** What stands on a board, as the list of sessions tells it of the boards that are not open (`sessionMarksOf`). It is new only when that is. */
export function useBoardMarks(nodes: readonly CreationFlowNode[]): readonly SessionMark[] {
  const marks = useMemo(() => sessionMarksOf(nodes.filter((node) => node.position).map((node) => {
    const { width, height } = canvasNodeDimensions(node);
    return { kind: node.data.kind, canvasData: { ...node.position, w: width, h: height }, content: node.data };
  })), [nodes]);
  const said = JSON.stringify(marks);
  // eslint-disable-next-line react-hooks/exhaustive-deps -- by what they say
  return useMemo(() => marks, [said]);
}

interface BoardPlaceProviderProps {
  sessionId: string | undefined;
  /** `useBoardExtent`. */
  extent: BoardExtent | null;
  /** `useBoardMarks`. */
  marks?: readonly SessionMark[];
  /** The workspace's revision of the board that is shown; absent for a draft, which has none. */
  revision?: number;
  /** The board has all its objects: one without any is empty, whatever the list of sessions says of it. */
  loaded: boolean;
  children: ReactNode;
}

/** Puts the board in its session's area, which holds all of it. */
export function BoardPlaceProvider({ sessionId, extent, marks, revision, loaded, children }: BoardPlaceProviderProps) {
  const { session, known } = useOpenSession(sessionId, extent, loaded, marks, revision);
  const auto = session?.stand.on !== 'ground' || session.stand.auto;
  // A session that has no ground stands off it, so that its objects cover nobody's.
  const { x, y, w, h } = (session && (session.stand.on === 'ground' ? session.stand.area : offGroundArea(session.size))) ?? NOWHERE;
  const corner = session?.corner ?? null, minX = corner?.minX ?? 0, minY = corner?.minY ?? 0;
  // By its numbers: the list is laid out anew with every read.
  const place = useMemo<BoardPlace>(() => {
    if (w === 0) return known ? FIELD_PLACE : UNKNOWN_PLACE;
    const area = { x, y, w, h };
    return { origin: boardOriginIn(area, { minX, minY }), area, auto, known };
  }, [auto, h, known, minX, minY, w, x, y]);
  return <Context.Provider value={place}>{children}</Context.Provider>;
}
