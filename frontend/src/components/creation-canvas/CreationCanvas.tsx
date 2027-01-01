import type { ReactNode } from 'react';
import '@seanhogg/builderforce-brain-ui/styles.css';
import '@/lib/canvasKindSettings.people';
import '@/lib/canvasKindSettings.simple';
import '@/lib/canvasKindSettings.dispatch';
import '@/lib/canvasKindSettings.custom';
import '@/lib/canvasKindSettings.board';
import '@/lib/canvasKindSettings.sales';
import '@/lib/canvasKindSettings.outreach';
import '@/lib/canvasKindSettings.dataArchitecture';
import '@/lib/canvasKindSettings.qa';
import '@/lib/canvasKindSettings.delivery';
import type { CanvasSurfaceId } from '@/lib/canvasSurfaces';
import type { CanvasLens } from '@/lib/canvasLens';
import type { CanvasSurfaceNodes } from './CanvasSurfaceRouter';
import { CanvasSurfaceActionsProvider } from './canvasSurfaceActions';
import { CanvasBoardProvider } from './canvasBoardContext';
import { CanvasHistoryProvider } from './canvasHistoryContext';
import { CanvasHostProvider, type CanvasHostValue } from './canvasHostContext';
import { CanvasRuntimeProvider } from './canvasRuntimeContext';
import { CanvasActionsProvider } from './canvasActionsContext';
import { CanvasChatProvider } from './canvasChatContext';
import { CanvasSessionHost } from './chrome/CanvasSessionHost';
import { CanvasHandlersProvider } from './chrome/useCanvasSessionActionHandlers';
import { CanvasInspectorBoard } from './inspector/inspectorContext';
import { CanvasShellRegion } from './regions/CanvasShellRegion';
import { CanvasHeaderRegion } from './regions/CanvasHeaderRegion';
import { CanvasInspectorRegion } from './regions/CanvasInspectorRegion';
import { CanvasDialogsRegion } from './regions/CanvasDialogsRegion';
import { CanvasStageRegion } from './regions/CanvasStageRegion';
import { CanvasPanelsRegion } from './regions/CanvasPanelsRegion';
import { CanvasBrainRegion } from './regions/CanvasBrainRegion';
import { CanvasComposerRegion } from './regions/CanvasComposerRegion';
import { BoardProblemsProvider } from './worldBoard/boardProblems';
import { WorldAreasProvider } from './worldBoard/worldAreas';
import { CanvasBoardNodes } from './boardNodes';
import { useHostWorldPorts } from './hostWorld/hostWorldContext';
export { CREATION_CANVAS_TOUR } from './canvasSeed';

/**
 * The canvas, as the regions it is made of. Each region reads the providers above it (the host's entry, the board, the session, what
 * the canvas derives, what it can do, how the person talks to Brain) and takes no props, so nothing here is carried down.
 */
function CanvasInner() {
  // A host that draws the World itself has its own header, and its conversations are beside the World, not in it.
  const inHostWorld = useHostWorldPorts() !== null;
  return (
    <CanvasBoardNodes><BoardProblemsProvider><WorldAreasProvider><CanvasRuntimeProvider><CanvasActionsProvider><CanvasHandlersProvider><CanvasInspectorBoard><CanvasChatProvider>
      <CanvasShellRegion>
        {!inHostWorld && <CanvasHeaderRegion />}
        <CanvasInspectorRegion />
        <CanvasDialogsRegion />
        <CanvasStageRegion>
          <CanvasPanelsRegion />
          {!inHostWorld && <><CanvasBrainRegion /><CanvasComposerRegion /></>}
        </CanvasStageRegion>
      </CanvasShellRegion>
    </CanvasChatProvider></CanvasInspectorBoard></CanvasHandlersProvider></CanvasActionsProvider></CanvasRuntimeProvider></WorldAreasProvider></BoardProblemsProvider></CanvasBoardNodes>
  );
}

export function CreationCanvas({ sessionId, persistence = 'server', lens = 'canvas', initialFocusId, focusRequest, initialShareOpen, initialPrompt, initialStarter, initialReading, initialPresent, initialModelComparisonIds, stageActive = true, hostSurfaces, initialSurface, onExitToLibrary, workspaceSwitcher }: { sessionId: string; persistence?: 'local' | 'server'; /** Workspace or media presentation. */ lens?: CanvasLens; initialFocusId?: string | null; focusRequest?: CanvasHostValue['focusRequest']; initialShareOpen?: boolean; initialPrompt?: string | null; initialStarter?: 'designer'; initialReading?: CanvasHostValue['initialReading']; initialPresent?: boolean; initialModelComparisonIds?: readonly string[]; stageActive?: boolean; /** Surfaces the embedding host implements itself — see `CanvasSurfaceRouter`. VS Code supplies `chat`, whose runs execute in the extension host. */ hostSurfaces?: CanvasSurfaceNodes; /** The initial surface requested by a deep link. */ initialSurface?: CanvasSurfaceId;
  /**
   * The way OUT of this board, on a phone — the last row of the header's project menu.
   *
   * A prop rather than a `router.push` in here because not every host has a library to
   * go back to: the VS Code webview opens one canvas and has no `/create` behind it, and
   * a back button that navigates nowhere is worse than no back button. The web page
   * passes the push; an embedding host passes nothing and the button is not drawn.
   */
  onExitToLibrary?: () => void;
  /** Workspace and project controls supplied by the web shell for the desktop header. */
  workspaceSwitcher?: ReactNode;
}) {
  // The app surface publishes its controls into the session bar, so the canvas has one bar instead of one per runtime.
  return <CanvasBoardProvider sessionId={sessionId} persistence={persistence} initialShareOpen={initialShareOpen} initialPresent={initialPresent} initialModelComparisonIds={initialModelComparisonIds} hostSurfaces={hostSurfaces} initialSurface={initialSurface}><CanvasHistoryProvider sessionId={sessionId}><CanvasSessionHost sessionId={sessionId} persistence={persistence} lens={lens}><CanvasHostProvider hostSurfaces={hostSurfaces} initialSurface={initialSurface} initialFocusId={initialFocusId} focusRequest={focusRequest} initialPrompt={initialPrompt} initialStarter={initialStarter} initialReading={initialReading} stageActive={stageActive} onExitToLibrary={onExitToLibrary} workspaceSwitcher={workspaceSwitcher}><CanvasSurfaceActionsProvider><CanvasInner /></CanvasSurfaceActionsProvider></CanvasHostProvider></CanvasSessionHost></CanvasHistoryProvider></CanvasBoardProvider>;
}
