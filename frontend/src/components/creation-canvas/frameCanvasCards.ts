import type { ReadBoardCamera } from './boardCamera';

/**
 * Bring these objects into view once they are on the board — the one deferred framing call: they were appended in this tick, so the
 * World has to receive them first.
 */
export function frameCanvasCards(camera: ReadBoardCamera, ids: readonly string[]): void {
  window.setTimeout(() => { camera()?.focusObjects(ids); }, 0);
}
