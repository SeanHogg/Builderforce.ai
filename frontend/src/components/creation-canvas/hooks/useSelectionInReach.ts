import { useCallback } from 'react';
import { useBoardOnScreen } from '@/lib/canvas/BoardOnScreenContext';
import { canvasSurfaceDefinition } from '@/lib/canvasSurfaces';
import { useCanvasFlowRefs, useCanvasSurfaceSlice } from '../canvasBoardSlices';
import { useCanvasSync } from '../canvasRuntimeContext';

/** Panels drawn over the canvas: a key pressed in one is that panel's. */
const PANELS = 'aside, [role="dialog"], [role="menu"], .aw-drawer';

/**
 * May a key act on the canvas's objects now, and on which? The shortcuts listen on the window, so without this Delete removed a
 * selection nobody could see: behind a conversation, inside a building, in a put-away frame, or from a button of another panel.
 * `reach(event)` is null when the key is not the objects'; else the selected ids that are on show (empty ⇒ nothing selected there).
 */
export function useSelectionInReach(selectionIds: () => string[], sceneOpen: boolean): (event: KeyboardEvent) => string[] | null {
  const onScreen = useBoardOnScreen();
  const { surface } = useCanvasSurfaceSlice();
  const { flowWrapRef, worldCameraRef } = useCanvasFlowRefs();
  const { framedBoardRef } = useCanvasSync();
  return useCallback((event) => {
    const objectsShown = canvasSurfaceDefinition(surface).showsObjects || sceneOpen || Boolean(worldCameraRef?.current);
    if (!onScreen || !objectsShown) return null;
    const at = event.target instanceof Element ? event.target : null;
    const nowhere = !at || at === document.body || at === document.documentElement;
    if (!nowhere && (!flowWrapRef.current?.contains(at) || at.closest(PANELS))) return null;
    const away = new Set((framedBoardRef.current.nodes ?? []).filter((node) => node.hidden === true).map((node) => node.id));
    return selectionIds().filter((id) => !away.has(id));
  }, [flowWrapRef, framedBoardRef, onScreen, sceneOpen, selectionIds, surface, worldCameraRef]);
}
