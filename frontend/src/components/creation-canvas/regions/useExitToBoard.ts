import { canvasLensDefinition, canvasLensExit, type CanvasLens } from '@/lib/canvasLens';
import { canvasWorldReading, type CanvasSurfaceId } from '@/lib/canvasSurfaces';
import { useCanvasSurfaceSlice } from '../canvasBoardSlices';
import { useCanvasSessionFacts } from '../chrome/canvasSessionContext';

/**
 * Where closing a surface lands: its recorded origin; else, for a surface the World draws as its object panel (a deep link
 * such as `?surface=insights`, with no origin), the World it is open in — closing a panel never leaves the World, in any lens;
 * else the lens's entry view. Null ⇒ stay.
 */
export function canvasExitTarget(lens: CanvasLens, surface: CanvasSurfaceId, origin: CanvasSurfaceId | null | undefined): CanvasSurfaceId | null {
  if (origin) return origin;
  const world = canvasWorldReading(surface, origin);
  if (world && world !== surface) return world;
  return canvasLensExit(canvasLensDefinition(lens), surface);
}

/** Close a panel to its recorded origin, the World it is open in, or the workspace’s entry view (`canvasExitTarget`). */
export function useExitToBoard(): () => void {
  const { lens } = useCanvasSessionFacts();
  const { surface, surfaceOrigin, setSurface } = useCanvasSurfaceSlice();
  return () => {
    const target = canvasExitTarget(lens, surface, surfaceOrigin);
    if (target) setSurface(target);
  };
}
