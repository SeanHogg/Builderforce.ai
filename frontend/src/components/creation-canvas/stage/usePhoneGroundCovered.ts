/*
 * No `'use client'`: a hook, imported only from inside the `CreationCanvas` client boundary.
 */
import { useCanvasViewSlice } from '../canvasBoardSlices';
import { useSessionDockSlice } from '../chrome/canvasSessionSlices';

/** On a phone an open card or dock covers the ground, so every bar that stands over the ground steps aside for it. */
export function usePhoneGroundCovered(): boolean {
  const { phoneViewport } = useCanvasViewSlice();
  const { openCardId, dockPanel } = useSessionDockSlice();
  return phoneViewport && Boolean(openCardId || dockPanel);
}
