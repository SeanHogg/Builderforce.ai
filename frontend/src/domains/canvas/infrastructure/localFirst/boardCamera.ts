/** Whether a board has a camera of its own to open with. Pure: no store, no React. */
import type { BoardViewport } from './boardRecords';

/** Where a board starts before anybody moves its camera: the canvas's own first value, and what the server answers when none was set. */
export const DEFAULT_BOARD_CAMERA: BoardViewport = { x: 0, y: 0, zoom: 1 };

/** The camera somebody left the board at, or undefined: none given, not a camera, or exactly {@link DEFAULT_BOARD_CAMERA}. */
export function storedCameraOf(viewport: { x?: unknown; y?: unknown; zoom?: unknown; own?: unknown } | null | undefined): BoardViewport | undefined {
  if (!viewport) return undefined;
  const { x, y, zoom, own } = viewport;
  if (typeof x !== 'number' || typeof y !== 'number' || typeof zoom !== 'number') return undefined;
  const isDefault = x === DEFAULT_BOARD_CAMERA.x && y === DEFAULT_BOARD_CAMERA.y && zoom === DEFAULT_BOARD_CAMERA.zoom;
  return isDefault ? undefined : { x, y, zoom, ...(own === true && { own }) };
}
