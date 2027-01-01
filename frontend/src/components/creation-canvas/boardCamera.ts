/**
 * THE camera port: what every hook that frames, zooms or reads a point of the canvas asks, in board pixels. Two things answer it:
 * the World on the stage (`useWorldCamera`, registered in `worldCameraRef` while its ground is on show) and the board
 * (React Flow, `flowRef`). A caller never knows which; the stored camera stays the board's own pan and zoom either way.
 */
import { useCallback, type RefObject } from 'react';
import type { FitViewOptions } from '@xyflow/react';
import { useCanvasFlowRefs } from './canvasBoardSlices';

export type FrameOptions = Pick<FitViewOptions, 'padding' | 'duration' | 'maxZoom' | 'minZoom'>;
export interface BoardPoint { x: number; y: number }
/** The board's pan (px) and zoom, as they are stored and shared. */
export interface BoardViewport extends BoardPoint { zoom: number }

export interface BoardCamera {
  /** Brings these objects into view. */
  focusObjects(ids: readonly string[], options?: FrameOptions): void;
  /** Brings every object into view. */
  fit(options?: FrameOptions): void;
  /** The board point under a screen point (client px); null off the canvas. */
  pointToBoard(client: BoardPoint): BoardPoint | null;
  /** The board point new objects are put at when nobody pointed; null when the view is not over the board. */
  centre(): BoardPoint | null;
  zoomIn(options?: { duration: number }): void;
  zoomOut(options?: { duration: number }): void;
  zoomLevel(): number | undefined;
  viewport(): BoardViewport | undefined;
  show(viewport: BoardViewport, options?: { duration: number }): void;
  /** Looks straight down. Absent ⇒ it always does (the flat board). */
  fromAbove?(): void;
}

/** What the port asks of a React Flow instance: each only when it is called, so a partial one answers what it can. */
interface FlowInstance {
  fitView: (options?: FitViewOptions) => unknown;
  screenToFlowPosition: (client: BoardPoint) => BoardPoint;
  getZoom: () => number;
  getViewport: () => BoardViewport;
  setViewport: (viewport: BoardViewport, options?: { duration: number }) => unknown;
  zoomIn: (options?: { duration: number }) => unknown;
  zoomOut: (options?: { duration: number }) => unknown;
}

const middleOfWindow = (): BoardPoint => ({ x: window.innerWidth / 2, y: window.innerHeight / 2 });

export function flowBoardCamera(flow: FlowInstance): BoardCamera {
  return {
    focusObjects: (ids, options) => { void flow.fitView({ nodes: ids.map((id) => ({ id })), ...options }); },
    fit: (options) => { void flow.fitView(options); },
    pointToBoard: (client) => flow.screenToFlowPosition(client),
    centre: () => flow.screenToFlowPosition(middleOfWindow()),
    zoomIn: (options) => { void flow.zoomIn(options); },
    zoomOut: (options) => { void flow.zoomOut(options); },
    zoomLevel: () => flow.getZoom?.(),
    viewport: () => flow.getViewport(),
    show: (viewport, options) => { void (options ? flow.setViewport(viewport, options) : flow.setViewport(viewport)); },
  };
}

/** The camera answering now: the World's while its ground is on show, else the board's; null with neither on screen. */
export type ReadBoardCamera = () => BoardCamera | null;

export function readBoardCamera(worldRef: RefObject<BoardCamera | null> | undefined, flowRef: RefObject<unknown> | undefined): BoardCamera | null {
  const flow = flowRef?.current as FlowInstance | null | undefined;
  return worldRef?.current ?? (flow ? flowBoardCamera(flow) : null);
}

/** A stable reader of the camera: call it when framing, never at render. */
export function useBoardCamera(): ReadBoardCamera {
  const { flowRef, worldCameraRef } = useCanvasFlowRefs();
  return useCallback(() => readBoardCamera(worldCameraRef, flowRef), [flowRef, worldCameraRef]);
}
