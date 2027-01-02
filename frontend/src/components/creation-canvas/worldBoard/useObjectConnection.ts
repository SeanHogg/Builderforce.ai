/*
 * No `'use client'`: a hook, imported only from inside the `CreationCanvas` client boundary.
 */
import { useMemo } from 'react';
import type { Connection } from '@/domains/canvas/domain/boardGraph';
import { isSelfConnection } from '@/lib/flowConnection';
import { useCanvasActionGroup, type CanvasActions } from '../canvasActionsContext';
import { useCanvasGraph } from '../canvasBoardSlices';
import { useCanvasSessionFacts } from '../chrome/canvasSessionContext';
import { useLatestRef } from '../hooks/useLatestRef';
import { stepOutletsOf } from './worldObjects';

export interface ObjectConnection {
  /** Whether connecting is offered at all: not to a reader, nor while somebody else holds the object that is selected. */
  offered: boolean;
  /** Somebody else holds this object, so it is no end of a connection now. */
  held: (id: string) => boolean;
  can: (source: string, target: string) => boolean;
  /** `outlet`: the way out it leaves by. A step that decides is connected by one of its own, or not at all. */
  connect: (source: string, target: string, outlet?: string | null) => void;
}

/** THE ONE CONNECTION RULE of the board, for the grips on the ground, the World's bar and the Outline. */
export function useObjectConnection(): ObjectConnection {
  // Undefined where the board publishes no actions.
  const interaction = useCanvasActionGroup('interaction') as CanvasActions['interaction'] | undefined;
  const { canEdit } = useCanvasSessionFacts();
  const nodes = useLatestRef(useCanvasGraph().nodes);
  const onConnect = interaction?.onConnect;
  const heldByOthers = interaction?.connectHeld;
  const offered = canEdit && onConnect !== undefined && interaction?.connectLocked !== true;
  return useMemo(() => {
    const held = (id: string) => heldByOthers?.has(id) === true;
    const between = (source: string, target: string, sourceHandle: string | null = null): Connection | null => {
      const connection = { source, target, sourceHandle, targetHandle: null };
      return offered && !isSelfConnection(connection) ? connection : null;
    };
    return {
      offered, held,
      can: (source, target) => between(source, target) !== null && !held(source) && !held(target),
      // One with an end that is held goes on to `onConnect`, which refuses it and says why.
      connect: (source, target, outlet) => {
        const connection = between(source, target, outlet);
        const from = nodes.current.find((node) => node.id === source);
        const outlets = from ? stepOutletsOf(from) : null;
        if (connection && (!outlets || outlets.some(({ id }) => id === outlet))) onConnect?.(connection);
      },
    };
  }, [heldByOthers, nodes, offered, onConnect]);
}
