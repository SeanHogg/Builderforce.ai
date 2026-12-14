import { canvasLensDefinition, canvasLensExit } from '@/lib/canvasLens';
import { useCanvasSurfaceSlice } from '../canvasBoardSlices';
import { useCanvasSessionFacts } from '../chrome/canvasSessionContext';

/**
 * "Leave this surface" goes to the board — unless the lens keeps a HOME surface (`lib/canvasLens.ts`, `holdsSurface`): then leaving
 * goes home, and leaving home is not a thing. A lens that draws no switcher would otherwise strand the reader on a bare board
 * one Escape away from the app it opened on.
 */
export function useExitToBoard(): () => void {
  const { lens } = useCanvasSessionFacts();
  const { surface, surfaceOrigin, setSurface } = useCanvasSurfaceSlice();
  return () => {
    const target = surfaceOrigin ?? canvasLensExit(canvasLensDefinition(lens), surface);
    if (target) setSurface(target);
  };
}
