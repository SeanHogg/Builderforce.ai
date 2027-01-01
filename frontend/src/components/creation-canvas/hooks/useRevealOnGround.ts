/*
 * No `'use client'`: a hook, imported only from inside the `CreationCanvas` client boundary.
 */
import { useCallback } from 'react';
import { objectPlaceId } from '@/lib/canvas/worldPlaceIds';
import { canvasSurfaceDefinition, canvasWorldReading } from '@/lib/canvasSurfaces';
import { useCanvasFlowRefs, useCanvasSurfaceSlice } from '../canvasBoardSlices';

/** The camera's own move; the handle is drawn where the object stands once it has ended. */
const CAMERA_MOVE_MS = 400;

/** The object's handle takes the keyboard when the control that asked for it went away with its panel. */
function focusHandle(id: string): void {
  if (document.activeElement && document.activeElement !== document.body) return;
  const handle = [...document.querySelectorAll<HTMLElement>('[data-handle]')].find((one) => one.dataset.handle === objectPlaceId(id));
  handle?.focus({ preventScroll: true });
}

/**
 * Brings one object into view where it stands on the World's ground, stepping out of whatever surface is open over it. False when
 * the ground cannot show it (the World is not on show, it cannot draw, or its panel holds the Board): the board then does it.
 */
export function useRevealOnGround(): (id: string) => boolean {
  const { worldCameraRef } = useCanvasFlowRefs();
  const { surface, surfaceOrigin, setSurface } = useCanvasSurfaceSlice();
  return useCallback((id) => {
    const camera = worldCameraRef?.current;
    const ground = canvasWorldReading(surface, surfaceOrigin);
    if (!camera || !ground) return false;
    if (canvasSurfaceDefinition(surface).worldReading === undefined) setSurface(ground);
    camera.focusObjects([id]);
    // The panel it was asked from closes in this same turn, and the browser drops the keyboard to the page.
    window.setTimeout(() => focusHandle(id), CAMERA_MOVE_MS);
    return true;
  }, [setSurface, surface, surfaceOrigin, worldCameraRef]);
}
