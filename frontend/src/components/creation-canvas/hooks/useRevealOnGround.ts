/*
 * No `'use client'`: a hook, imported only from inside the `CreationCanvas` client boundary.
 */
import { useCallback } from 'react';
import { objectPlaceId } from '@/lib/canvas/worldPlaceIds';
import { CANVAS_LANDING_SURFACE, canvasSurfaceDefinition, canvasWorldReading } from '@/lib/canvasSurfaces';
import { useCanvasFlowRefs, useCanvasRefsSlice, useCanvasSurfaceSlice } from '../canvasBoardSlices';

/** The camera's own move; the handle is drawn where the object stands once it has ended. */
const CAMERA_MOVE_MS = 400;

/** The object's handle takes the keyboard when the control that asked for it went away with its panel. */
function focusHandle(id: string): void {
  if (document.activeElement && document.activeElement !== document.body) return;
  const handle = [...document.querySelectorAll<HTMLElement>('[data-handle]')].find((one) => one.dataset.handle === objectPlaceId(id));
  handle?.focus({ preventScroll: true });
}

/** Steps out of whatever surface is open over the World's ground, back to the reading it was opened from. On the ground already ⇒ nothing. */
export function useReturnToGround(): () => void {
  const { surface, surfaceOrigin, setSurface } = useCanvasSurfaceSlice();
  return useCallback(() => {
    if (canvasSurfaceDefinition(surface).worldReading === undefined) setSurface(canvasWorldReading(surface, surfaceOrigin) ?? CANVAS_LANDING_SURFACE);
  }, [setSurface, surface, surfaceOrigin]);
}

/**
 * Brings one object into view where it stands on the World's ground, stepping out of whatever surface is open over it. While the
 * ground is not on show (an editor drawn on its own, a World still loading) the World opens at the object instead (`useWorldCamera`).
 */
export function useRevealOnGround(): (id: string) => void {
  const { worldCameraRef } = useCanvasFlowRefs();
  const { pendingFocusRef } = useCanvasRefsSlice();
  const returnToGround = useReturnToGround();
  return useCallback((id) => {
    const camera = worldCameraRef.current;
    returnToGround();
    if (camera) camera.focusObjects([id]);
    else pendingFocusRef.current = id;
    // The panel it was asked from closes in this same turn, and the browser drops the keyboard to the page.
    window.setTimeout(() => focusHandle(id), CAMERA_MOVE_MS);
  }, [pendingFocusRef, returnToGround, worldCameraRef]);
}
