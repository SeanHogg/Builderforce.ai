/*
 * No `'use client'`: a hook, imported only from inside the `CreationCanvas` client boundary.
 */
import { useCallback, useEffect, useRef } from 'react';
import type { WorldCamera } from '@builderforce/knowledge-graph-view';
import { DEFAULT_CANVAS_SURFACE } from '@/lib/canvasSurfaces';
import { useCanvasFlowRefs, useCanvasSurfaceSlice } from '../canvasBoardSlices';
import type { CreationFlowNode } from '../CreationNode';
import { useLatestRef } from '../hooks/useLatestRef';
import { worldBoardCamera } from './worldBoardCamera';

/**
 * Puts the World's camera behind the canvas's ONE camera (`useBoardCamera`) while its ground is on show. With the Board open in
 * the World's panel the flat board is what is being worked on, so it answers instead. Returns the stable listener the World
 * tells its camera to.
 */
export function useWorldCamera(nodes: readonly CreationFlowNode[]): (camera: WorldCamera | null) => void {
  const { worldCameraRef, flowWrapRef } = useCanvasFlowRefs();
  const { surface } = useCanvasSurfaceSlice();
  const shown = useLatestRef(nodes);
  const live = useRef<WorldCamera | null>(null);
  const answers = useLatestRef(surface !== DEFAULT_CANVAS_SURFACE);
  const publish = useCallback(() => {
    if (!worldCameraRef) return;
    const world = answers.current ? live.current : null;
    worldCameraRef.current = world && worldBoardCamera(world, () => shown.current, () => ({ width: flowWrapRef.current?.clientWidth ?? 0, height: flowWrapRef.current?.clientHeight ?? 0 }));
  }, [answers, flowWrapRef, shown, worldCameraRef]);
  useEffect(() => { publish(); }, [publish, surface]);
  useEffect(() => () => { live.current = null; if (worldCameraRef) worldCameraRef.current = null; }, [worldCameraRef]);
  return useCallback((camera) => { live.current = camera; publish(); }, [publish]);
}
