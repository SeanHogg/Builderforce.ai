/*
 * No `'use client'`: a hook, imported only from inside the `CreationCanvas` client boundary.
 */
import { canvasSurfaceDefinition } from '@/lib/canvasSurfaces';
import { useCanvasSurfaceSlice } from '../canvasBoardSlices';
import { useWorldOnStage } from './useWorldOnStage';

/** Is the World itself what is being worked on — its ground, where the objects stand — rather than a surface open in its panel? */
export function useGroundOnStage(): boolean {
  const { surface } = useCanvasSurfaceSlice();
  const worldOnStage = useWorldOnStage();
  return worldOnStage && canvasSurfaceDefinition(surface).worldReading !== undefined;
}
