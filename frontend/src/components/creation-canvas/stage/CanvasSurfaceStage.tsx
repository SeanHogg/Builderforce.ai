import { canvasWorldOpening, canvasWorldReading } from '@/lib/canvasSurfaces';
import { useEffect, useMemo } from 'react';
import { useBoardOnScreen } from '@/lib/canvas/BoardOnScreenContext';
import { CanvasSurfaceRouter } from '../CanvasSurfaceRouter';
import { BoardAgentWorld } from './BoardAgentWorld';
import { useHostWorldPorts } from '../hostWorld/hostWorldContext';
import { WorldObjectBar } from '../worldBoard/WorldObjectBar';
import { BoardNoticesProvider } from '../worldBoard/boardNotices';
import { WorldViewsSlotProvider } from '../worldBoard/worldViewsSlot';
import { WorldRoomDesignTab } from '../canvasLazyPanels';
import { useCanvasGraph, useCanvasPromptSlice, useCanvasSurfaceSlice } from '../canvasBoardSlices';
import { useShownBoardName } from '../useShownBoardName';
import { BrainSurfaceProvider } from '../brainSurfaceContext';
import { useCanvasHost } from '../canvasHostContext';
import { useCanvasLensScope, useCanvasSync } from '../canvasRuntimeContext';
import { useCanvasActionGroup } from '../canvasActionsContext';
import { useCanvasChatComposer, useCanvasChatPlacement } from '../canvasChatContext';
import { useCanvasSessionFacts } from '../chrome/canvasSessionContext';
import { useObjectChrome } from '../objectTools/useObjectChrome';
import { useExitToBoard } from '../regions/useExitToBoard';
import { lastUserSaid } from './worldPeople';
import { useObjectRename } from './useObjectRename';
import { useObjectView } from './useObjectView';
import { useStageSurfaces } from './useStageSurfaces';
import { useSurfacePanelView } from './useSurfacePanelView';
import { useWorldOnStage } from './useWorldOnStage';
import { useWorldStage } from './worldStage';

const NO_SLOT = () => undefined;

/**
 * The runtime that takes the centre: the World, with the open surface in its object panel. It is handed nothing: what each surface is
 * drawn as is `useStageSurfaces`. The App surface is not one of those: it opens in the World's object panel over the still-visible
 * world — the shared `ObjectPanel`, drawn from `objectView`, with the app kept alive by `CanvasObjectPanelRegion` and laid over the
 * panel's page frame, `objectSlot`. Every other surface the World reads
 * (`canvasWorldReading`) is drawn by that same panel too, as its body (`useSurfacePanelView`): there is ONLY the World, and a
 * surface never replaces it. Only an object opened with no origin (a lens's entry object) is drawn on its own.
 */
export function CanvasSurfaceStage({ objectSlot }: { objectSlot?: (frame: HTMLElement | null) => void } = {}) {
  const onScreen = useBoardOnScreen();
  const worldOnStage = useWorldOnStage();
  // A host that draws the World is handed the bar for it (`BoardAgentWorld`).
  const inHostWorld = useHostWorldPorts() !== null;
  const { sessionId } = useCanvasSessionFacts();
  const { hostSurfaces } = useCanvasHost();
  const { nodes } = useCanvasGraph();
  const { surface, surfaceOrigin, setSurface, setPromptPlacement, surfaceDef } = useCanvasSurfaceSlice();
  const { setPrompt } = useCanvasPromptSlice();
  const { surfaceNode } = useCanvasSync();
  const { evermindProjectId: projectId, roomSessionApp, sessionApp } = useCanvasLensScope();
  const title = useShownBoardName();
  const brain = useCanvasActionGroup('brain');
  const { composer } = useCanvasChatComposer();
  const { promptInBrainPanel, effectivePromptPlacement } = useCanvasChatPlacement();
  // What the viewer last sent: the world shows it as a brief bubble over their own figure.
  const userSaid = useMemo(() => lastUserSaid(brain.brainMessages), [brain.brainMessages]);
  const exitToBoard = useExitToBoard();
  // The App surface's object panel: the shared World panel, its page frame filled by the kept-alive app.
  // Every object's title is renamed through the board's one card writer, only where cards can be edited (`useObjectRename`).
  const renameFor = useObjectRename();
  const appNodeId = sessionApp?.app?.nodeId;
  const renameApp = useMemo(() => renameFor(appNodeId), [renameFor, appNodeId]);
  const renameSurfaceObject = useMemo(() => renameFor(surfaceNode?.id), [renameFor, surfaceNode?.id]);
  // The object that is open, with what a card would put around it. The app is kept running, so it is never swapped for its card.
  const appOpen = surface === 'app';
  const appNode = useMemo(() => (appOpen ? nodes.find(({ id }) => id === appNodeId) ?? null : null), [appNodeId, appOpen, nodes]);
  const chrome = useObjectChrome(appOpen ? appNode : surfaceDef.scope === 'object' ? surfaceNode : null, { folds: !appOpen });
  const objectView = useObjectView({ open: appOpen && objectSlot !== undefined, title: sessionApp?.app?.title ?? title, tools: chrome.tools,
    onRename: renameApp, onClose: exitToBoard, setSurface, bodySlot: objectSlot ?? NO_SLOT });
  /** Put a draft in THE ONE composer (and show it): a closed prompt floats open. Measure ▸ Visitors' "Apply in composer". */
  const composeDraft = (text: string) => { setPrompt(text); if (effectivePromptPlacement === 'closed') setPromptPlacement('float'); };
  const surfaces = useStageSurfaces({ exitToBoard, composeDraft });
  const routed = <CanvasSurfaceRouter surface={surface} hostSurfaces={hostSurfaces} surfaces={surfaces} />;
  // Only a host's own World is on stage without a reading: an object opened from nowhere then opens in it as well.
  const worldReading = canvasWorldReading(surface, surfaceOrigin) ?? (worldOnStage ? 'knowledge' : null);
  // In the World every other surface is an object too: the World's ONE object panel draws it over the still-visible world.
  // What it is drawn as is the registry's ONE answer (`canvasWorldOpening`): a World reading is the 3D World itself, no panel.
  const inPanel = worldReading !== null && canvasWorldOpening(surface) === 'panel';
  const panelBody = inPanel ? chrome.face ?? surfaces[surface] ?? null : null;
  const panelView = useSurfacePanelView({ surface, body: panelBody, object: surfaceNode?.data, tools: chrome.tools, onRename: renameSurfaceObject, onClose: exitToBoard });
  // A board on show without the World has no use for the one the last session left running (`worldStage.tsx`).
  const shellStage = useWorldStage(), withoutWorld = onScreen && !worldOnStage;
  useEffect(() => { if (withoutWorld) shellStage?.letGo(); }, [shellStage, withoutWorld]);
  // `!worldReading` only narrows the `reading` prop: `worldOnStage` already implies a reading.
  if (!onScreen || !worldOnStage || !worldReading) return routed;
  // The providers are how a Brain card drawn in the World's panel knows whether the conversation is open, and how the World's views
  // reach its bar.
  return <BrainSurfaceProvider value={brain.brainSurface}><WorldViewsSlotProvider><BoardNoticesProvider><BoardAgentWorld
      reading={worldReading}
      objectView={objectView ?? panelView}
      roomDesigner={<WorldRoomDesignTab />}
      prompt={surface === 'knowledge' && !promptInBrainPanel ? composer : undefined}
      sessionId={sessionId}
      projectId={projectId}
      workforceKey={roomSessionApp?.id}
      workforceCard={roomSessionApp?.siteId}
      agentsRequest={brain.worldAgentsRequest}
      occupants={brain.roomOccupants}
      selfId={brain.rosterSelfId}
      userSaid={userSaid}
      onExit={exitToBoard}
      composeDraft={composeDraft}
    /></BoardNoticesProvider>{!inHostWorld && <WorldObjectBar />}</WorldViewsSlotProvider></BrainSurfaceProvider>;
}
