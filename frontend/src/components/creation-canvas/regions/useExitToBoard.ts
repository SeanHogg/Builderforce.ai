import { canvasLensDefinition, canvasLensExit } from '@/lib/canvasLens';
import { useCanvasSurfaceSlice } from '../canvasBoardSlices';
import { useCanvasSessionFacts } from '../chrome/canvasSessionContext';

/** Close a panel to its recorded origin or the workspace’s entry view. */
export function useExitToBoard(): () => void {
  const { lens } = useCanvasSessionFacts();
  const { surface, surfaceOrigin, setSurface } = useCanvasSurfaceSlice();
  return () => {
    const target = surfaceOrigin ?? canvasLensExit(canvasLensDefinition(lens), surface);
    if (target) setSurface(target);
  };
}
