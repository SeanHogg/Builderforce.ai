import type { RefObject } from 'react';
import type { FitViewOptions } from '@xyflow/react';

/** What framing needs of the board: the React Flow instance, null while the board is not on screen. */
type BoardFlowRef = RefObject<{
  fitView: (options?: FitViewOptions) => Promise<boolean>;
  getZoom: () => number;
} | null>;

/**
 * Pan (and zoom out, when they do not fit) to these cards once they are on the board — the one deferred framing call: the cards
 * were appended in this tick, so React Flow has to receive them first.
 */
export function frameCanvasCards(flowRef: BoardFlowRef, ids: readonly string[], options: Pick<FitViewOptions, 'padding' | 'duration' | 'maxZoom'>): void {
  window.setTimeout(() => { void flowRef.current?.fitView({ nodes: ids.map((id) => ({ id })), ...options }); }, 0);
}

/**
 * Bring cards the person has just added into view, at the zoom they are reading at. A card is placed at the middle of the WINDOW and
 * moved off any card already there, and the board draws only what is inside its own pane: with the board in the World's side panel
 * that put a new card below the pane, so "Added …" was said over a board that showed nothing new.
 */
export function showAddedCanvasCards(flowRef: BoardFlowRef, ids: readonly string[]): void {
  const zoom = flowRef.current?.getZoom?.();
  frameCanvasCards(flowRef, ids, { padding: .2, duration: 320, ...(zoom ? { maxZoom: zoom } : {}) });
}
