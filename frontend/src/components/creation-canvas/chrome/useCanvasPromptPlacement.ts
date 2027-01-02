import { useEffect } from 'react';
import { useLatestCallback } from '@/hooks/useLatestCallback';
import { effectiveCanvasPromptPlacement } from '@/lib/canvasPromptPlacement';
import { useOnPreviewPick } from '@/lib/workspace/previewPick';

interface CanvasPromptPlacementInputs {
  hostOwnsSurface: boolean;
  brainIsSurface: boolean;
  brainSurfaceOpen: boolean;
  askingMode?: boolean;
  openBrainDock: () => void;
}

/** Drafts, preview picks and the first-run question need a visible composer. */
export function useCanvasPromptPlacement({ hostOwnsSurface, brainIsSurface, brainSurfaceOpen, askingMode, openBrainDock }: CanvasPromptPlacementInputs) {
  const brainDockDrawn = brainSurfaceOpen && !brainIsSurface;
  const placement = effectiveCanvasPromptPlacement({ hostOwnsSurface, brainIsSurface, brainDockDrawn });
  const reveal = useLatestCallback(() => {
    if (!hostOwnsSurface && placement === 'closed') openBrainDock();
  });
  useOnPreviewPick(reveal);
  useEffect(() => {
    if (askingMode) reveal();
  }, [askingMode, reveal]);
  return { brainDockDrawn, placement, inBrainPanel: placement === 'docked', reveal };
}
