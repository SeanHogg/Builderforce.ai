import { useState, type ReactNode } from 'react';
import { CanvasDrawingToolbar } from '../stage/CanvasDrawingToolbar';
import { CanvasPresentBar } from '../stage/CanvasPresentBar';
import { CanvasSelectionToolbar } from '../stage/CanvasSelectionToolbar';
import { CanvasFrameFocusBar, CanvasIntakeNotices, CanvasLargeSessionNotice, CanvasLoadingSkeleton } from '../stage/CanvasBoardNotices';
import { CanvasBoardStage } from '../stage/CanvasBoardStage';
import { CanvasSurfaceStage } from '../stage/CanvasSurfaceStage';
import { CanvasObjectPanelRegion } from './CanvasObjectPanelRegion';

/**
 * The stage: the World, where the board's objects stand on the ground, with the tools that float over it (each reads what it
 * needs) and the object panel. It places `children` — the panels, the Brain and the composer — over the World, inside the stage.
 */
export function CanvasStageRegion({ children }: { children?: ReactNode }) {
  // The World object panel's page frame: the shared panel hands it to the stage's object view, the region lays the app over it.
  const [objectSlot, setObjectSlot] = useState<HTMLElement | null>(null);
  return (
    <CanvasBoardStage>
      <CanvasIntakeNotices />
      <CanvasDrawingToolbar />
      <CanvasPresentBar />
      <CanvasSelectionToolbar />
      <CanvasFrameFocusBar />
      <CanvasLoadingSkeleton />
      <CanvasLargeSessionNotice />
      <CanvasObjectPanelRegion slot={objectSlot} />
      <CanvasSurfaceStage objectSlot={setObjectSlot} />
      {children}
    </CanvasBoardStage>
  );
}
