/*
 * No `'use client'`: a hook, imported only from inside the `CreationCanvas` client boundary.
 */
import { useCallback } from 'react';
import { objectPlaceId } from '@/lib/canvas/worldPlaceIds';
import { CANVAS_LANDING_SURFACE, canvasSurfaceDefinition, canvasWorldReading } from '@/lib/canvasSurfaces';
import { useCanvasFlowRefs, useCanvasRefsSlice, useCanvasSurfaceSlice } from '../canvasBoardSlices';

/** The camera's own move; the handle is drawn where the object stands once it has ended. */
const CAMERA_MOVE_MS = 400;

/** The World as a whole. Not a stop on the Tab key's way, so it takes the keyboard only while it is given it here. */
function focusGround(ground: HTMLElement): void {
  ground.tabIndex = -1;
  ground.addEventListener('blur', () => ground.removeAttribute('tabindex'), { once: true });
  ground.focus({ preventScroll: true });
}

/**
 * Gives the keyboard to the object when the control that asked for it went away with its panel: to its handle on the ground, to its
 * row in the Outline where no handle is drawn (no WebGL, a World still loading), and to the World itself where the Outline is closed.
 */
function focusObject(id: string): void {
  const ground = document.querySelector<HTMLElement>('.aw-shell');
  const active = document.activeElement;
  if (active && active !== document.body && active !== ground) return;
  const named = (name: 'handle' | 'outlineRow', attribute: string, value: string) => [...document.querySelectorAll<HTMLElement>(`[${attribute}]`)].find((one) => one.dataset[name] === value && !one.hidden);
  const object = named('handle', 'data-handle', objectPlaceId(id)) ?? named('outlineRow', 'data-outline-row', id);
  if (object) object.focus({ preventScroll: true });
  else if (ground && active !== ground) focusGround(ground);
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
    // The panel it was asked from closes in this same turn, and the browser drops the keyboard to the page: it is picked up as soon
    // as that has happened, and handed to the handle if that is drawn only once the camera has arrived.
    window.setTimeout(() => focusObject(id), 0);
    window.setTimeout(() => focusObject(id), CAMERA_MOVE_MS);
  }, [pendingFocusRef, returnToGround, worldCameraRef]);
}
