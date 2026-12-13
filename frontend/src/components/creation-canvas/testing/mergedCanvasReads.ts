/**
 * TEST-ONLY merged reads. Production readers take the narrow slice hooks; a test that asserts across several slices of one value
 * reads them all here, so no wide hook exists in the app just for the tests. `useBoardGroups` / `useSessionGroups` read the same
 * slices as a RECORD of groups — what the test providers re-publish with a few fields replaced.
 */
import {
  useCanvasBranchingSlice, useCanvasDrawingSlice, useCanvasFlowRefs, useCanvasFocusSlice, useCanvasGraph, useCanvasI18nSlice, useCanvasLiveSlice, useCanvasMenusSlice, useCanvasModelSlice,
  useCanvasNoticeText, useCanvasNoticeWriters, useCanvasPanelsSlice, useCanvasPromptSlice, useCanvasRefsSlice, useCanvasRevisionSlice, useCanvasSelection, useCanvasSurfaceSlice,
  useCanvasTemplatesSlice, useCanvasTurnSlice, useCanvasViewSlice,
} from '../canvasBoardSlices';
import {
  useSessionDisplaySlice, useSessionDockSlice, useSessionMetricsSlice, useSessionObjectsSlice, useSessionPanelsSlice, useSessionProposalsSlice, useSessionTimelineSlice,
} from '../chrome/canvasSessionSlices';

/** The board's state groups, as published. */
export function useBoardStateGroups() {
  return {
    refs: useCanvasRefsSlice(), revision: useCanvasRevisionSlice(), surface: useCanvasSurfaceSlice(), menus: useCanvasMenusSlice(), templates: useCanvasTemplatesSlice(), panels: useCanvasPanelsSlice(),
    focus: useCanvasFocusSlice(), live: useCanvasLiveSlice(), drawing: useCanvasDrawingSlice(), view: useCanvasViewSlice(), branching: useCanvasBranchingSlice(), i18n: useCanvasI18nSlice(),
    turn: useCanvasTurnSlice(), model: useCanvasModelSlice(), prompt: useCanvasPromptSlice(),
  };
}

/** Every group of the board, as published. */
export function useBoardGroups() {
  return { graph: useCanvasGraph(), selection: useCanvasSelection(), noticeText: useCanvasNoticeText(), noticeWriters: useCanvasNoticeWriters(), flow: useCanvasFlowRefs(), ...useBoardStateGroups() };
}

/** The session host's state groups, as published. */
export function useSessionGroups() {
  return {
    panels: useSessionPanelsSlice(), metrics: useSessionMetricsSlice(), dock: useSessionDockSlice(), timeline: useSessionTimelineSlice(), display: useSessionDisplaySlice(),
    proposals: useSessionProposalsSlice(), objects: useSessionObjectsSlice(),
  };
}

/** The objects, the selection and the pill. */
export function useMergedBoard() {
  return { ...useCanvasGraph(), ...useCanvasSelection(), ...useCanvasNoticeText(), ...useCanvasNoticeWriters(), ...useCanvasFlowRefs() };
}

/** Everything else the canvas's own state holds. */
export function useMergedBoardState() {
  const g = useBoardStateGroups();
  return {
    ...g.refs, ...g.revision, ...g.surface, ...g.menus, ...g.templates, ...g.panels, ...g.focus, ...g.live, ...g.drawing, ...g.view, ...g.branching, ...g.i18n, ...g.turn, ...g.model, ...g.prompt,
  };
}

/** The session host's state. */
export function useMergedSessionState() {
  const g = useSessionGroups();
  return { ...g.panels, ...g.metrics, ...g.dock, ...g.timeline, ...g.display, ...g.proposals, ...g.objects };
}
