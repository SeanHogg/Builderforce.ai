/*
 * No `'use client'`: a hook, imported only from inside the `CreationCanvas` client boundary.
 */
import { useEffect, useMemo, useRef } from 'react';
import type { WorldEditing } from '@builderforce/knowledge-graph-view';
import type { RoomSurroundings, WorldArranger } from '@builderforce/knowledge-graph-view/room-designer';
import { sessionsOnGround, useWorldSessions } from '@/lib/canvas/WorldSessionsContext';
import { useLayoutState } from '@/lib/canvas/useWorldLayout';
import { objectPlaceId } from '@/lib/canvas/worldPlaceIds';
import { useCanvasGraph } from '../canvasBoardSlices';
import { useCanvasActionHistory } from '../canvasHistoryContext';
import { useCanvasHistorySteps } from '../hooks/useCanvasHistoryCheckpoint';
import { useLatestRef } from '../hooks/useLatestRef';
import { useBoardPlace } from '../worldBoard/boardPlace';
import { useWorldAreas } from '../worldBoard/worldAreas';
import { groundRectOf } from '../worldBoard/worldObjects';
import { arrangeWorld } from './arrangeWorld';

/** All but the board's own rows. */
export type WorldAround = Omit<RoomSurroundings, 'places' | 'privateIds' | 'copy'>;

/**
 * The World round this board's office, for a 3D file of it: the towns, the workspace's layout, the sessions, and the way to arrange it
 * all like a file. The same sources in every host (`CanvasWorldSurface`, `HostedWorldSurface`).
 */
export function useWorldAround(sessionId: string | undefined, editing: WorldEditing | undefined): WorldAround {
  const { layout, canEdit } = useLayoutState();
  const sessions = useWorldSessions(sessionId ?? null);
  const { towns } = useWorldAreas();
  const { goneRef, lastStep, redoStackRef } = useCanvasActionHistory();
  const { nodes } = useCanvasGraph();
  const { origin } = useBoardPlace();
  const latest = useLatestRef({ editing, nodes, origin, sessions, ...useCanvasHistorySteps() });
  const shown = useRef(false);
  useEffect(() => {
    shown.current = true;
    return () => { shown.current = false; };
  }, []);
  const arrange = useMemo<WorldArranger>(() => ({
    allowed: canEdit,
    apply: (plan, fileName) => arrangeWorld(plan, fileName, {
      editing: () => latest.current.editing,
      sessions: () => (shown.current ? latest.current.sessions : null),
      onGround: sessionsOnGround,
      board: {
        step: lastStep,
        gone: () => goneRef.current,
        ruler: () => {
          const { origin: from } = latest.current;
          let read: typeof nodes = [], byPlace = new Map<string, (typeof nodes)[number]>();
          return (id) => {
            const { nodes: standing } = latest.current;
            if (read !== standing) { read = standing; byPlace = new Map(standing.map((node) => [objectPlaceId(node.id), node])); }
            const node = byPlace.get(id);
            return node?.position ? groundRectOf(node, from) : null;
          };
        },
        back: () => latest.current.stepBack(),
        forgetRedo: () => { redoStackRef.current = redoStackRef.current.slice(0, -1); },
      },
    }),
  }), [canEdit, goneRef, lastStep, latest, redoStackRef]);
  // Selecting an object makes a new `editing`: what may be done to the objects is the same.
  const editable = editing?.editable, carried = editing?.carried;
  return useMemo(() => ({
    towns, layout, sessions: sessions ?? undefined, arrange, ...(editable !== undefined && carried && { editing: { editable, carried } }),
  }), [arrange, carried, editable, layout, sessions, towns]);
}
