import { createContext, useContext } from 'react';
import {
  CANVAS_LANDING_SURFACE,
  canvasSurfaceDefinition,
  type CanvasSurfaceDef,
  type CanvasSurfaceId,
} from '@/lib/canvasSurfaces';

/**
 * Which surface the canvas is currently reading itself through, published to the chrome
 * that has to answer questions ABOUT it. Defaults to the World, where every canvas opens.
 */
const CanvasSurfaceContext = createContext<CanvasSurfaceId>(CANVAS_LANDING_SURFACE);

export const CanvasSurfaceProvider = CanvasSurfaceContext.Provider;

/** The active surface's rules — what chrome reads instead of comparing ids. */
export function useCanvasSurfaceDefinition(): CanvasSurfaceDef {
  return canvasSurfaceDefinition(useContext(CanvasSurfaceContext));
}
