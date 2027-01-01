import type { FrameOptions, ReadBoardCamera } from './boardCamera';

/**
 * Pan (and zoom out, when they do not fit) to these cards once they are on the board — the one deferred framing call: the cards
 * were appended in this tick, so the view has to receive them first.
 */
export function frameCanvasCards(camera: ReadBoardCamera, ids: readonly string[], options: FrameOptions): void {
  window.setTimeout(() => { camera()?.focusObjects(ids, options); }, 0);
}

/**
 * Bring cards the person has just added into view, at the zoom they are reading at. A card is placed at the middle of the WINDOW and
 * moved off any card already there, and the board draws only what is inside its own pane: with the board in the World's side panel
 * that put a new card below the pane, so "Added …" was said over a board that showed nothing new.
 */
export function showAddedCanvasCards(camera: ReadBoardCamera, ids: readonly string[]): void {
  const zoom = camera()?.zoomLevel();
  frameCanvasCards(camera, ids, { padding: .2, duration: 320, ...(zoom ? { maxZoom: zoom } : {}) });
}
