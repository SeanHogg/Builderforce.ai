import { createGroupContext } from '../canvasSliceContext';
import type { CanvasSessionState } from './CanvasSessionHost';

/*
 * THE SESSION'S STATE, GROUPED BY CONCERN — the panels, the metrics, the Brain dock, the timeline, the full-screen flag, the proposals
 * under review and the object bookkeeping each publish their own group, so a reader of the timeline is not re-rendered when a panel
 * opens. (The session's FACTS and CONTROLS are already their own memoized contexts in `canvasSessionContext`.)
 */
const sessionState = createGroupContext<CanvasSessionState>()('useCanvasSessionState', 'CanvasSessionHost', ['panels', 'metrics', 'dock', 'timeline', 'display', 'proposals', 'objects']);

export const CanvasSessionStateProvider = sessionState.Provider;
/** The history, diagnostics and conversation panels. */
export const useSessionPanelsSlice = () => sessionState.useGroup('panels');
/** The outcome-metrics panel. */
export const useSessionMetricsSlice = () => sessionState.useGroup('metrics');
/** The dock panel and the Brain dock's placement. */
export const useSessionDockSlice = () => sessionState.useGroup('dock');
/** The session timeline and the presentation step. */
export const useSessionTimelineSlice = () => sessionState.useGroup('timeline');
/** Whether the canvas is full screen. */
export const useSessionDisplaySlice = () => sessionState.useGroup('display');
/** The proposals under review, auto-apply and the session mode. */
export const useSessionProposalsSlice = () => sessionState.useGroup('proposals');
/** Which objects are persisted, the dataset row limit and whether the prompt is being composed. */
export const useSessionObjectsSlice = () => sessionState.useGroup('objects');
