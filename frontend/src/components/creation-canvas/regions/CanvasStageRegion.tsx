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

/**
 * The stage: the board (React Flow, rendered unconditionally so the viewport, the selection and every node's state survive a trip
 * through another surface and back), the tools that float over it (each reads what it needs), the object panel and the runtime that
 * takes the centre. It places `children` — the panels, the Brain and the composer — over the board, inside the stage.
 *
 * It is the one place the streaming Brain surface is published to the board's cards (`BrainSurfaceProvider`): the board flow itself
 * takes no props and reads none of it, so a streamed token re-renders the Brain Object and not the board.
 */
export function CanvasStageRegion({ children }: { children?: ReactNode }) {
  // The World object panel's page frame: the shared panel hands it to the stage's object view, the region lays the app over it.
  const [objectSlot, setObjectSlot] = useState<HTMLElement | null>(null);
  const { phoneViewport } = useCanvasViewSlice();
  const { surface } = useCanvasSurfaceSlice();
  const { brainSurface } = useCanvasActionGroup('brain');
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
      <BrainSurfaceProvider value={brainSurface}><CanvasBoardFlow /></BrainSurfaceProvider>
      <CanvasObjectPanelRegion slot={objectSlot} />
      <CanvasSurfaceStage objectSlot={setObjectSlot} />
      {children}
    </CanvasBoardStage>
  );
}
