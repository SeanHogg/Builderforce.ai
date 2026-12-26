import { useState, type ReactNode } from 'react';
import { BoardViewControls } from '../chrome/BoardViewControls';
import { CanvasDrawingToolbar } from '../stage/CanvasDrawingToolbar';
import { CanvasPresentBar } from '../stage/CanvasPresentBar';
import { CanvasSelectionToolbar } from '../stage/CanvasSelectionToolbar';
import { CanvasFrameFocusBar, CanvasIntakeNotices, CanvasLargeSessionNotice, CanvasLoadingSkeleton } from '../stage/CanvasBoardNotices';
import { CanvasBoardFlow } from '../stage/CanvasBoardFlow';
import { CanvasBoardStage } from '../stage/CanvasBoardStage';
import { CanvasSurfaceStage } from '../stage/CanvasSurfaceStage';
import { BrainSurfaceProvider } from '../brainSurfaceContext';
import { useCanvasSurfaceSlice, useCanvasViewSlice } from '../canvasBoardSlices';
import { useCanvasActionGroup } from '../canvasActionsContext';
import { CanvasObjectPanelRegion } from './CanvasObjectPanelRegion';
import { BoardPanelFrame } from '../stage/BoardPanelFrame';
import { DEFAULT_CANVAS_SURFACE } from '@/lib/canvasSurfaces';

/**
 * The stage: the board (React Flow, rendered unconditionally so the viewport, the selection and every node's state survive a trip
 * through another surface and back), the tools that float over it (each reads what it needs), the object panel and the runtime that
 * takes the centre. It places `children` — the panels, the Brain and the composer — over the board, inside the stage.
 *
 * It is the one place the streaming Brain surface is published to the board's cards (`BrainSurfaceProvider`): the board flow itself
 * takes no props and reads none of it, so a streamed token re-renders the Brain Object and not the board.
 */
export function CanvasStageRegion({ children }: { children?: ReactNode }) {
  // The World object panel's page frame: the shared panel hands it to the stage's object view, the region lays the app (or,
  // with the Board open, the board itself) over it. One surface is open at a time, so the two never share it.
  const [objectSlot, setObjectSlot] = useState<HTMLElement | null>(null);
  const { phoneViewport } = useCanvasViewSlice();
  const { surface } = useCanvasSurfaceSlice();
  const { brainSurface } = useCanvasActionGroup('brain');
  const boardSlot = surface === DEFAULT_CANVAS_SURFACE ? objectSlot : null;
  return (
    <CanvasBoardStage>
      {!phoneViewport && surface === 'graph' && <BoardViewControls />}
      <CanvasIntakeNotices />
      <CanvasDrawingToolbar />
      <CanvasPresentBar />
      <CanvasSelectionToolbar />
      <CanvasFrameFocusBar />
      <CanvasLoadingSkeleton />
      <CanvasLargeSessionNotice />
      {/* The ONE board: opened from the World it is laid over the object panel's page frame (never mounted a second time). */}
      <BoardPanelFrame slot={boardSlot}>
        {boardSlot && <CanvasSelectionToolbar inBoardPanel />}
        <BrainSurfaceProvider value={brainSurface}><CanvasBoardFlow /></BrainSurfaceProvider>
      </BoardPanelFrame>
      <CanvasObjectPanelRegion slot={objectSlot} />
      <CanvasSurfaceStage objectSlot={setObjectSlot} />
      {children}
    </CanvasBoardStage>
  );
}
