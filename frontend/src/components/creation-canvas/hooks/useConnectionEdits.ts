/*
 * No `'use client'`: a hook, imported only from inside the `CreationCanvas` client boundary.
 */
import { useCallback } from 'react';
import { sameEnds, type Edge } from '@/domains/canvas/domain/boardGraph';
import { type ConnectionStyle, edgeVisuals } from '@/lib/canvasConnectionStyle';
import { useCanvasDrawingSlice, useCanvasGraph, useCanvasI18nSlice, useCanvasNoticeWriters, useCanvasSelection } from '../canvasBoardSlices';
import { useCanvasSync } from '../canvasRuntimeContext';
import { STREET_NAME_MAX, streetOf } from '../worldBoard/streets';

/**
 * What is done to a connection that is there: its name, its direction, how it is drawn, and taking it away. One with an end somebody
 * else holds stays as it is, and it says so: the server keeps the same rule (`objectLocks.ts`).
 */
export function useConnectionEdits() {
  const { nodes, edges, setEdges } = useCanvasGraph();
  const { t } = useCanvasI18nSlice();
  const { setNotice } = useCanvasNoticeWriters();
  const { selectedIds } = useCanvasSelection();
  const { heldByOthers } = useCanvasSync();
  const { connectionStyle, setConnectionStyleState } = useCanvasDrawingSlice();

  const held = useCallback((edge: Edge) => Boolean(heldByOthers?.has(edge.source) || heldByOthers?.has(edge.target)), [heldByOthers]);
  /** True, having said why, when this connection is not to be touched now. */
  const refused = useCallback((id: string) => {
    if (!edges.some((edge) => edge.id === id && held(edge))) return false;
    setNotice(t('noticeObjectLocked'));
    return true;
  }, [edges, held, setNotice, t]);

  /** False when it was refused and the connection is still there. */
  const removeConnection = useCallback((id: string): boolean => {
    if (refused(id)) return false;
    setEdges((current) => current.filter((edge) => edge.id !== id));
    return true;
  }, [refused, setEdges]);

  /**
   * Without a name it is called what it means, as a new one is. The name of a way out is the run's, and stays. False when it does not
   * have the name that was asked for.
   */
  const renameConnection = useCallback((id: string, name: string): boolean => {
    const edge = edges.find((one) => one.id === id);
    if (!edge || streetOf(edge, nodes).wayOut || refused(id)) return false;
    const kind = typeof edge.data?.connectionKind === 'string' ? edge.data.connectionKind : 'reference';
    const label = name.trim().slice(0, STREET_NAME_MAX) || kind;
    if (label !== edge.label) setEdges((current) => current.map((one) => (one.id === id ? { ...one, label } : one)));
    return true;
  }, [edges, nodes, refused, setEdges]);

  /** Turn it round. Where one already goes that way there is nothing to turn it into. */
  const reverseConnection = useCallback((id: string) => {
    const edge = edges.find((one) => one.id === id);
    if (!edge || !streetOf(edge, nodes).reversible || refused(id)) return;
    const { source, target, sourceHandle, targetHandle, ...rest } = edge;
    const turned: Edge = { ...rest, source: target, target: source, ...(targetHandle ? { sourceHandle: targetHandle } : {}), ...(sourceHandle ? { targetHandle: sourceHandle } : {}) };
    if (edges.some((one) => one.id !== id && sameEnds(one, turned))) {
      const { from, to } = streetOf(turned, nodes);
      setNotice(t('worldBar.connected', { from, to }));
      return;
    }
    setEdges((current) => current.map((one) => (one.id === id ? turned : one)));
  }, [edges, nodes, refused, setEdges, setNotice, t]);

  /**
   * Choose the connector style, and RESTYLE the connections between the selected objects.
   *
   * A style control that only armed the next draw would be unusable on a diagram that already exists. So one press does both, and
   * the same `edgeVisuals` translation runs for the new edge and the existing ones.
   */
  const setConnectionStyle = useCallback((patch: Partial<ConnectionStyle>) => {
    const next = { ...connectionStyle, ...patch };
    setConnectionStyleState(next);
    const chosen = new Set(selectedIds);
    const between = (edge: Edge) => chosen.has(edge.source) && chosen.has(edge.target);
    if (edges.some((edge) => between(edge) && held(edge))) setNotice(t('noticeObjectLocked'));
    const restyled = (edge: Edge) => between(edge) && !held(edge);
    setEdges((current) => (current.some(restyled)
      ? current.map((edge) => (restyled(edge) ? { ...edge, ...edgeVisuals(next), data: { ...edge.data, connectionStyle: next } } : edge))
      : current));
  }, [connectionStyle, edges, held, selectedIds, setConnectionStyleState, setEdges, setNotice, t]);

  return { removeConnection, renameConnection, reverseConnection, setConnectionStyle };
}
