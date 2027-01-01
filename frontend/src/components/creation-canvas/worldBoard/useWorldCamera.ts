/*
 * No `'use client'`: a hook, imported only from inside the `CreationCanvas` client boundary.
 */
import { useCallback, useEffect } from 'react';
import type { WorldCamera } from '@builderforce/knowledge-graph-view';
import { useCanvasFlowRefs, useCanvasRefsSlice, useCanvasViewSlice } from '../canvasBoardSlices';
import type { CreationFlowNode } from '../CreationNode';
import { useLatestRef } from '../hooks/useLatestRef';
import { worldBoardCamera } from './worldBoardCamera';

/**
 * Puts the World's camera behind the canvas's ONE camera (`useBoardCamera`) while its ground is on show, and opens the World where
 * the board says to: at the object somebody asked for before the ground was there, else where this person left it. A stored camera is
 * in screen px, so on a phone it can look past every object: there the objects are framed instead. Returns the stable listener
 * the World tells its camera to.
 */
export function useWorldCamera(nodes: readonly CreationFlowNode[]): (camera: WorldCamera | null) => void {
  const { worldCameraRef, flowWrapRef } = useCanvasFlowRefs();
  const { pendingViewportRef, pendingFocusRef } = useCanvasRefsSlice();
  const { cameraStored, phoneViewport } = useCanvasViewSlice();
  const shown = useLatestRef(nodes);
  const phone = useLatestRef(phoneViewport);

  const openThere = useCallback(() => {
    const camera = worldCameraRef?.current;
    const asked = pendingFocusRef?.current, left = pendingViewportRef?.current;
    if (!camera || (!asked && !left) || !shown.current.length) return;
    if (asked && !shown.current.some((node) => node.id === asked)) return;
    if (pendingFocusRef) pendingFocusRef.current = null;
    if (pendingViewportRef) pendingViewportRef.current = null;
    if (asked) camera.focusObjects([asked]);
    else if (phone.current) camera.fit();
    else if (left) camera.show(left);
  }, [pendingFocusRef, pendingViewportRef, phone, shown, worldCameraRef]);

  const loaded = nodes.length > 0;
  useEffect(openThere, [cameraStored, loaded, openThere]);
  useEffect(() => () => { if (worldCameraRef) worldCameraRef.current = null; }, [worldCameraRef]);
  return useCallback((world) => {
    if (!worldCameraRef) return;
    worldCameraRef.current = world && worldBoardCamera(world, () => shown.current, () => ({ width: flowWrapRef.current?.clientWidth ?? 0, height: flowWrapRef.current?.clientHeight ?? 0 }));
    openThere();
  }, [flowWrapRef, openThere, shown, worldCameraRef]);
}
