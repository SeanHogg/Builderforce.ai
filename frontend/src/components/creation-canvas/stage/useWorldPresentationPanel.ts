/*
 * No `'use client'`: a hook, imported only from inside the `CreationCanvas` client boundary.
 */
import { useEffect } from 'react';
import { presentationStepAt, type PresentationStep } from '@/lib/canvasPresentation';
import { useCanvasLiveSlice } from '../canvasBoardSlices';
import { useCanvasActionGroup } from '../canvasActionsContext';
import { useSessionTimelineSlice } from '../chrome/canvasSessionSlices';
import { useLatestRef } from '../hooks/useLatestRef';

const NO_STEPS: readonly PresentationStep[] = [];

/** The World place a board object stands as (`BoardAgentWorld`'s destinations): ONE spelling for every object and app. */
export function objectPlaceId(nodeId: string): string {
  return `object:${nodeId}`;
}

/** The place the presentation shows now, or null while not presenting or with no step to show. Pure. */
export function presentationPlace(presenting: boolean, steps: readonly PresentationStep[], step: number): string | null {
  if (!presenting) return null;
  const at = presentationStepAt(steps, step);
  return at ? objectPlaceId(at.nodeId) : null;
}

/**
 * PRESENTING IN THE WORLD. The presentation walks the board's sequence; in the World each step's object opens in the World's
 * ONE object panel, through the same open every place in the World uses (`openPlace`), so the step is SHOWN beside the Brain
 * rather than the flat board's camera moving behind the World. Presenting hides neither the Brain nor the composer
 * (`brainChatShown`); a full-screen stage is its own explicit action (the panel's Full screen, the canvas's).
 */
export function useWorldPresentationPanel(openPlace: (id: string) => void): void {
  const { presentMode } = useCanvasLiveSlice();
  // A host that publishes no editing group (an embedded World, a region test) has no sequence to walk.
  const editing: { presentationSteps?: readonly PresentationStep[] } | undefined = useCanvasActionGroup('editing');
  const { presentStep } = useSessionTimelineSlice();
  const place = presentationPlace(presentMode, editing?.presentationSteps ?? NO_STEPS, presentStep);
  const open = useLatestRef(openPlace);
  // Once per step: a step that is already showing is not opened again on every render.
  useEffect(() => { if (place) open.current(place); }, [place, open]);
}
