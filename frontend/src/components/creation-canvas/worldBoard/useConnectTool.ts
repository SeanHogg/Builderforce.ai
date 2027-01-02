/*
 * No `'use client'`: hooks, imported only from inside the `CreationCanvas` client boundary.
 */
import { useCallback, useEffect, useMemo } from 'react';
import type { WorldConnecting, WorldEditing } from '@builderforce/knowledge-graph-view';
import { nodeIdOfPlace, objectPlaceId } from '@/lib/canvas/worldPlaceIds';
import { useCanvasActionGroup, type CanvasActions } from '../canvasActionsContext';
import { useCanvasDrawingSlice, useCanvasGraph, useCanvasI18nSlice, useCanvasNoticeWriters } from '../canvasBoardSlices';
import { useLatestRef } from '../hooks/useLatestRef';
import { streetBetween } from './streets';
import { useObjectConnection } from './useObjectConnection';
import { stepOutletsOf } from './worldObjects';

export interface ConnectPress {
  on: boolean;
  /** Both ends are chosen: which way out the connection leaves by is the bar's to ask, and the tool is then put down. */
  asked: boolean;
  /** Takes Connect in hand, from an object when one is given, or puts it down. Whatever else was in hand is put down. */
  press: (from?: string) => void;
}

/** Connect as the World's bar has it. */
export function useConnectPress(): ConnectPress {
  const { connecting, setConnecting, setCanvasGesture } = useCanvasDrawingSlice();
  const cancelPlacing = (useCanvasActionGroup('intake') as CanvasActions['intake'] | undefined)?.cancelPlacing;
  const on = Boolean(connecting);
  const press = useCallback((from?: string) => {
    if (on) { setConnecting(null); return; }
    cancelPlacing?.();
    setCanvasGesture('pan');
    setConnecting({ from: from ?? null });
  }, [cancelPlacing, on, setCanvasGesture, setConnecting]);
  return { on, asked: connecting?.to !== undefined, press };
}

/**
 * Connect as the World's port: the first pick is where the connection starts, the second where it goes. An object that cannot be an
 * end leaves the tool in hand, and one somebody else holds says so. The details of the connection then open (`WorldStreetMenu`). Made through the ONE connection rule (`useObjectConnection`).
 */
export function useConnectTool(select: WorldEditing['select']): WorldConnecting | null {
  const { connecting, setConnecting, setStreet, drawing, canvasGesture } = useCanvasDrawingSlice();
  const placing = (useCanvasActionGroup('intake') as CanvasActions['intake'] | undefined)?.placing;
  const { nodes, edges } = useCanvasGraph();
  const { setNotice } = useCanvasNoticeWriters();
  const { t } = useCanvasI18nSlice();
  const connection = useObjectConnection();
  const latest = useLatestRef(nodes), latestEdges = useLatestRef(edges);
  const on = Boolean(connecting);
  const other = Boolean(drawing || placing) || canvasGesture === 'select' || !connection.offered;
  // One tool in hand at a time, and none once the World is left.
  useEffect(() => { if (on && other) setConnecting(null); }, [on, other, setConnecting]);
  useEffect(() => (on ? () => setConnecting(null) : undefined), [on, setConnecting]);

  // One whose start was deleted begins again.
  const from = connecting?.from && nodes.some(({ id }) => id === connecting.from) ? connecting.from : null;
  const waits = on && !other && connecting?.to === undefined;
  return useMemo(() => (waits ? {
    from: from && objectPlaceId(from),
    cancel: () => setConnecting(null),
    pick: (place) => {
      const id = nodeIdOfPlace(place), nodeOf = (one: string) => latest.current.find((node) => node.id === one);
      if (id === null || !nodeOf(id)) return;
      if (connection.held(id)) { setNotice(t('noticeObjectLocked')); return; }
      if (from === null) { select([place], 'only'); setConnecting({ from: id }); return; }
      if (!connection.can(from, id)) return;
      const start = nodeOf(from);
      if (start && stepOutletsOf(start)) { select([objectPlaceId(from), place], 'only'); setConnecting({ from, to: id }); return; }
      // Two that are connected already are not connected again: the street that is there shows what it is.
      if (!streetBetween(latestEdges.current, from, id)) connection.connect(from, id);
      setStreet({ one: from, other: id });
      select([place], 'only');
      setConnecting(null);
    },
  } : null), [connection, from, latest, latestEdges, select, setConnecting, setNotice, setStreet, t, waits]);
}
