/*
 * No `'use client'`: a hook, imported only from inside the `CreationCanvas` client boundary.
 */
import { canvasWorldReading, type CanvasSurfaceId } from '@/lib/canvasSurfaces';
import { useCanvasSurfaceSlice } from '../canvasBoardSlices';
import { useCanvasHost } from '../canvasHostContext';
import { useHostWorldPorts } from '../hostWorld/hostWorldContext';

/**
 * Is the Agent World the stage — the surface has a World reading (`canvasWorldReading`) and the host does not draw that surface
 * itself? While it is, the World owns the board's panels (a connector dock opens in its ONE object panel), so nothing
 * beside it may mount a second copy. A host that draws the World itself always has it on stage: whatever is opened, opens in it.
 */
export function useWorldOnStage(destination?: CanvasSurfaceId): boolean {
  const { surface, surfaceOrigin } = useCanvasSurfaceSlice();
  const { hostSurfaces } = useCanvasHost();
  const inHostWorld = useHostWorldPorts() !== null;
  const target = destination ?? surface;
  return inHostWorld || (canvasWorldReading(target, surfaceOrigin) !== null && !hostSurfaces?.[target]);
}
