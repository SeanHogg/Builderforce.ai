/**
 * THE camera port: what every hook that frames, zooms or reads a point of the canvas asks, in board pixels. The World on the stage
 * answers it (`useWorldCamera`, registered in `worldCameraRef` while its ground is on show); the stored camera stays a pan and zoom.
 */
import { useCallback } from 'react';
import { useCanvasFlowRefs } from './canvasBoardSlices';

export interface BoardPoint { x: number; y: number }
/** The board's pan (px) and zoom, as they are stored and shared. `own`: a person looked there themselves. */
export interface BoardViewport extends BoardPoint { zoom: number; own?: true }

export interface BoardCamera {
  /** Brings these objects into view. */
  focusObjects(ids: readonly string[]): void;
  /** Brings every object into view. */
  fit(): void;
  /** The board point under a screen point (client px); null off the canvas. */
  pointToBoard(client: BoardPoint): BoardPoint | null;
  /** The board point new objects are put at when nobody pointed; null when the view is not over the board. */
  centre(): BoardPoint | null;
  zoomIn(): void;
  zoomOut(): void;
  viewport(): BoardViewport | undefined;
  show(viewport: BoardViewport): void;
  /** Looks straight down. */
  fromAbove(): void;
}

/** The camera answering now; null while the World's ground is not on screen. */
export type ReadBoardCamera = () => BoardCamera | null;

/** A stable reader of the camera: call it when framing, never at render. */
export function useBoardCamera(): ReadBoardCamera {
  const { worldCameraRef } = useCanvasFlowRefs();
  return useCallback(() => worldCameraRef?.current ?? null, [worldCameraRef]);
}
