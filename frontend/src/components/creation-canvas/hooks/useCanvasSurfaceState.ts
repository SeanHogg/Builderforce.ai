/** Which surface the board shows, and the per-viewer chrome preferences beside it — bar, prompt placement, phase. */
import { useCallback, useMemo, useState, useSyncExternalStore } from 'react';
import { normalizeModelComparisonIds } from '@/lib/modelComparisonRequest';
import { CANVAS_LANDING_SURFACE, canvasSurfaceDefinition, type CanvasSurfaceId, DEFAULT_CANVAS_SURFACE, writeCanvasSurface } from '@/lib/canvasSurfaces';
import { readCanvasBarCollapsed, writeCanvasBarCollapsed } from '@/lib/canvasChrome';
import { type CanvasPromptPlacement, DEFAULT_CANVAS_PROMPT_PLACEMENT, readCanvasPromptPlacement, writeCanvasPromptPlacement } from '@/lib/canvasPromptPlacement';
import { type CanvasPhase, readChosenCanvasPhase, writeCanvasPhase } from '@/lib/canvasPhases';
import { viewForStage, workspaceViewDefinition } from '@/lib/workspaceViews';
import { useReadingRequest } from '../canvasSurfaceActions';
import { boardFrontier, type ReadinessNode } from '@/lib/canvasPhaseReadiness';
import { useCanvasPhaseReadiness } from './useCanvasPhaseReadiness';
import { useLatestRef } from './useLatestRef';

/**
 * The stored chrome preferences are READ, not mirrored into state by a mount effect: an
 * external-store read whose server snapshot is the default, so SSR and hydration render the
 * default and the client then shows the stored choice — the same two frames the effect gave.
 * Nothing else writes these keys, so there is
 * nothing to subscribe to; a choice made this session is held in state and wins.
 */
function subscribeNever() {
  return () => {};
}
const barCollapsedServerSnapshot = () => false;
const promptPlacementServerSnapshot = () => DEFAULT_CANVAS_PROMPT_PLACEMENT;
const phaseServerSnapshot = () => undefined;

export interface UseCanvasSurfaceStateDeps {
  initialModelComparisonIds: readonly string[];
  initialSurface: CanvasSurfaceId | undefined;
  /** The canvas whose phase this is — the phase is remembered per canvas, not per browser. */
  sessionId: string;
  /** The board — phase READINESS is derived from it (`lib/canvasPhaseReadiness.ts`), and its
   *  frontier is where a canvas with no remembered phase opens. */
  nodes: readonly ReadinessNode[];
}

export function useCanvasSurfaceState({ initialModelComparisonIds, initialSurface, sessionId, nodes }: UseCanvasSurfaceStateDeps) {
  /**
   * WHICH SURFACE this canvas is being read through — the board, the 3D space, or the
   * conversation. Every surface but the board replaces the flat view rather than
   * floating over it: two live views of the same objects would compete for the same
   * pointer, and the point of a surface is to read the work one way without distraction.
   *
   * ONE state, because it is one question. 3D used to keep its own boolean beside this
   * (`useCanvasThreeD`, which the three other spatial canvases still use), and a second
   * answer to "what am I looking at?" is a second control that can disagree with the
   * first. The rail and the phone stack both drive THIS, and `data-view` publishes it to
   * the stylesheet — see `lib/canvasSurfaces.ts`.
   *
   * A model comparison opens straight into the space: the whole point of running two
   * models side by side is to read the results in depth.
   */
  const comparisonModelIds = useMemo(() => normalizeModelComparisonIds(initialModelComparisonIds), [initialModelComparisonIds]);
  // With no deep link the canvas lands on THE WORLD with no object open (`CANVAS_LANDING_SURFACE`), never on the Board's panel:
  // an object's panel opens only when the person clicks it, or a command / deep link (`initialSurface`) names it. A model
  // comparison lands there too: the World's room reading is the space the results are read in.
  const initialBoardSurface = initialSurface && canvasSurfaceDefinition(initialSurface).scope === 'board' ? initialSurface : CANVAS_LANDING_SURFACE;
  const [surface, setSurfaceState] = useState<CanvasSurfaceId>(initialBoardSurface);
  const latestSurface = useLatestRef(surface);
  /**
   * The object an object-scoped surface is about. Null for every board surface, and
   * the reason a surface can be `page` at all: a page is a page OF something.
   */
  const [surfaceTarget, setSurfaceTarget] = useState<string | null>(null);
  const surfaceDef = canvasSurfaceDefinition(surface);
  /**
   * Whether the session bar is folded to what the canvas IS DOING.
   *
   * Read from storage as an external store (see `subscribeNever`) rather than as the
   * initial state: reading `localStorage` into the first render is a hydration mismatch,
   * and the bar arriving expanded for one frame is the safe direction to be wrong in.
   */
  const storedBarCollapsed = useSyncExternalStore(subscribeNever, readCanvasBarCollapsed, barCollapsedServerSnapshot);
  const [barCollapsedChoice, setBarCollapsedState] = useState<boolean | null>(null);
  const barCollapsed = barCollapsedChoice ?? storedBarCollapsed;
  /**
   * Where the prompt lives — floating, docked into Brain, or closed. Read the way the
   * folded bar is: storage read into the first render is a hydration mismatch, and a
   * prompt that arrives floating for one frame is the safe direction.
   */
  const storedPromptPlacement = useSyncExternalStore(subscribeNever, readCanvasPromptPlacement, promptPlacementServerSnapshot);
  const [promptPlacementChoice, setPromptPlacementState] = useState<CanvasPromptPlacement | null>(null);
  const promptPlacement = promptPlacementChoice ?? storedPromptPlacement;
  const setPromptPlacement = useCallback((next: CanvasPromptPlacement) => {
    setPromptPlacementState(next);
    writeCanvasPromptPlacement(next);
  }, []);
  const setBarCollapsed = useCallback((next: boolean) => {
    setBarCollapsedState(next);
    writeCanvasBarCollapsed(next);
  }, []);
  /** The return destination. Objects opened from the flat board infer it when the caller omits the origin. */
  const [surfaceOrigin, setSurfaceOrigin] = useState<CanvasSurfaceId | null>(null);
  const setSurface = useCallback((next: CanvasSurfaceId, targetId: string | null = null, origin?: CanvasSurfaceId | null) => {
    setSurfaceState(next);
    // Object editors address a board object.
    const objectScoped = canvasSurfaceDefinition(next).scope === 'object';
    setSurfaceTarget(objectScoped ? targetId : null);
    setSurfaceOrigin(
      origin === undefined && objectScoped && latestSurface.current === DEFAULT_CANVAS_SURFACE
        ? DEFAULT_CANVAS_SURFACE
        : origin ?? null,
    );
    // The registry decides what is worth remembering — a PLACE the user chose, never a
    // projection of the board they were already on, and never a surface that cannot be
    // restored without the object it was about.
    writeCanvasSurface(next);
  }, [latestSurface]);
  /** Return to the recorded origin, with the room as the default destination. */
  const exitSurface = useCallback(() => setSurface(surfaceOrigin ?? 'room'), [setSurface, surfaceOrigin]);
  /**
   * Which stage of ITS OWN methodology this canvas is in — see `lib/canvasPhases.ts`
   * for why this is not `useFounderJourney()`. Remembered PER CANVAS: a choice made on
   * one canvas says nothing about another.
   *
   * With nothing remembered the canvas opens at its frontier AS LOADED, and stays there.
   * The live frontier is only the answer while the board is still loading (the server
   * renders it too — an empty board's frontier is Idea — so SSR and hydration agree).
   * Following it after that would move the reader mid-task: add a deployment while working
   * in Run and the lens, the tabs and the bar tint would jump to Measure under them. The
   * canvas does not decide where someone is; it OFFERS the next phase instead (the path
   * card's "Go to Measure", `CanvasPhasePath`).
   */
  const phaseReadiness = useCanvasPhaseReadiness(nodes);
  const frontier = phaseReadiness.frontier;
  const readStoredPhase = useCallback(() => readChosenCanvasPhase(sessionId), [sessionId]);
  const storedPhase = useSyncExternalStore(subscribeNever, readStoredPhase, phaseServerSnapshot);
  // Keyed by the canvas, so an embedding host that swaps canvases in place never carries
  // one canvas's choice (or its loaded frontier) into the next.
  const [phaseChoice, setPhaseState] = useState<{ sessionId: string; phase: CanvasPhase } | null>(null);
  const [loadedFrontier, setLoadedFrontier] = useState<{ sessionId: string; phase: CanvasPhase } | null>(null);
  /** Called once by the session loader with the board it loaded — the first call per canvas wins. */
  const settleLoadedPhase = useCallback((loaded: readonly ReadinessNode[]) => {
    setLoadedFrontier((previous) => (previous?.sessionId === sessionId ? previous : { sessionId, phase: boardFrontier(loaded) }));
  }, [sessionId]);
  const phase = (phaseChoice?.sessionId === sessionId ? phaseChoice.phase : undefined)
    ?? storedPhase
    ?? (loadedFrontier?.sessionId === sessionId ? loadedFrontier.phase : undefined)
    ?? frontier;
  const { request: requestReading } = useReadingRequest();
  const setPhase = useCallback((next: CanvasPhase, options?: { keepSurface?: boolean }) => {
    setPhaseState({ sessionId, phase: next });
    writeCanvasPhase(next, sessionId);
    // A lens lifting the phase floor only needs the phase OFFERED (`useCanvasLens`) — it is not
    // the person selecting a stage, so it must not move them off the view they are on.
    if (options?.keepSurface) return;
    // Selecting a stage OPENS that stage's default view (`lib/workspaceViews.ts`: Idea and
    // Reach the board, Make the preview, Run the runs, Measure the insights). Every default
    // surface is in its own phase's offer, so this also covers what the old narrowing did —
    // never leaving the reader on a surface the new phase does not offer.
    const view = workspaceViewDefinition(viewForStage(next));
    if (view.reading) requestReading(view.reading);
    setSurface(view.surface);
  }, [sessionId, setSurface, requestReading]);
  return { comparisonModelIds, setSurfaceState, surfaceTarget, surfaceOrigin, surface, exitSurface, surfaceDef, setSurface, promptPlacement, setPromptPlacement, barCollapsed, phase, setPhase, phaseReadiness, settleLoadedPhase, setBarCollapsed };
}
