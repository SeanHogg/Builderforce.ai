/*
 * No `'use client'`: a hook, imported only from inside the `CreationCanvas` client boundary.
 */
import { canvasWorldReading, type CanvasSurfaceId } from '@/lib/canvasSurfaces';
import { useCanvasSurfaceSlice } from '../canvasBoardSlices';
import { useCanvasHost } from '../canvasHostContext';

/**
 * Is the Agent World the stage — the surface has a World reading (`canvasWorldReading`) and the host does not draw that surface
 * itself? While it is, the World owns the board's panels (a connector dock opens in its ONE object panel), so nothing that
 * mounts beside the flat board may mount a second copy.
 */
export function useWorldOnStage(destination?: CanvasSurfaceId): boolean {
  const { surface, surfaceOrigin } = useCanvasSurfaceSlice();
  const { hostSurfaces } = useCanvasHost();
  const target = destination ?? surface;
  return canvasWorldReading(target, surfaceOrigin) !== null && !hostSurfaces?.[target];
}
