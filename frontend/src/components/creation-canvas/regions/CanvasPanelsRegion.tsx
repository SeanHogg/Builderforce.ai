import { CanvasSidePanels } from '../stage/CanvasSidePanels';
import { CanvasWorkspaceOverlays } from '../stage/CanvasWorkspaceOverlays';
import { CanvasHistoryPanel } from '../stage/CanvasHistoryPanel';
import { CanvasOutcomeMetricsPanel } from '../stage/CanvasOutcomeMetricsPanel';
import { CanvasConversationPanel, CanvasDiagnosticsPanel } from '../stage/CanvasSessionPanels';
import { CanvasChangeSetPanel, CanvasMergePanel } from '../stage/CanvasReviewPanels';

/** Every panel that opens over the board, in mount order — each reads the groups it needs. */
export const CanvasPanelsRegion = () => <><CanvasSidePanels /><CanvasWorkspaceOverlays /><CanvasHistoryPanel /><CanvasOutcomeMetricsPanel /><CanvasConversationPanel /><CanvasDiagnosticsPanel /><CanvasChangeSetPanel /><CanvasMergePanel /></>;
