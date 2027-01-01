import { createGroupContext } from './canvasSliceContext';
import type { CanvasBoardValue } from './canvasBoardContext';

/*
 * THE BOARD, GROUPED BY CONCERN. `CanvasBoardValue` (the objects, the selection, the pill, and everything else the canvas's own state
 * holds) is published as one group per concern, so a region reads only the group it uses and is re-rendered only when that group changes.
 */
const board = createGroupContext<CanvasBoardValue>()('useCanvasBoard', 'CanvasBoardProvider', [
  'graph', 'selection', 'noticeText', 'noticeWriters', 'flow', 'refs', 'revision', 'surface', 'menus', 'templates', 'panels', 'focus', 'live', 'drawing', 'view', 'branching', 'i18n', 'turn', 'model', 'prompt',
]);

export const CanvasBoardValueProvider = board.Provider;
/** The objects and connections, and their writers. */
export const useCanvasGraph = () => board.useGroup('graph');
/** What is selected, and the writers. */
export const useCanvasSelection = () => board.useGroup('selection');
/** The pill's text — re-renders its reader whenever the pill changes. */
export const useCanvasNoticeText = () => board.useGroup('noticeText');
/** The pill's writers (`setNotice`, `noteSaveState`) — never re-render their reader. */
export const useCanvasNoticeWriters = () => board.useGroup('noticeWriters');
/** The World's camera, the element it is measured through, and the placement helpers. */
export const useCanvasFlowRefs = () => board.useGroup('flow');
/** The refs async readers share (and `commitRevision`) — never change identity. */
export const useCanvasRefsSlice = () => board.useGroup('refs');
/** The revision as the diagnostics panel shows it. */
export const useCanvasRevisionSlice = () => board.useGroup('revision');
/** Which surface is showing, the phase, the prompt's placement and the bar's collapse. */
export const useCanvasSurfaceSlice = () => board.useGroup('surface');
/** The share / more / actions menus and sheets. */
export const useCanvasMenusSlice = () => board.useGroup('menus');
/** The template browser, the frame presets and the invite draft. */
export const useCanvasTemplatesSlice = () => board.useGroup('templates');
/** The node panel, the object picker and the inspector's focus. */
export const useCanvasPanelsSlice = () => board.useGroup('panels');
/** The frame / training / ship / publish / release focus and the talk-track. */
export const useCanvasFocusSlice = () => board.useGroup('focus');
/** The live session, present mode, who is followed, the shared room. */
export const useCanvasLiveSlice = () => board.useGroup('live');
/** The pen in hand, the pointer gesture and the connector's kind and style. */
export const useCanvasDrawingSlice = () => board.useGroup('drawing');
/** The stored camera, hidden objects, the phone viewport, the title and the scope mode. */
export const useCanvasViewSlice = () => board.useGroup('view');
/** The branch parent, the merge under review and the build in progress. */
export const useCanvasBranchingSlice = () => board.useGroup('branching');
/** The translators, the formatter, the router and the toast. */
export const useCanvasI18nSlice = () => board.useGroup('i18n');
/** The Brain turn in flight: the run, its trace, the gate and the refusal. */
export const useCanvasTurnSlice = () => board.useGroup('turn');
/** The model the next turn runs on and the options offered. */
export const useCanvasModelSlice = () => board.useGroup('model');
/** The prompt being typed. */
export const useCanvasPromptSlice = () => board.useGroup('prompt');
