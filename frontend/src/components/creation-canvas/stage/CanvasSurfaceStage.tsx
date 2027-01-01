import { CANVAS_LANDING_SURFACE, canvasWorldOpening, canvasWorldReading } from '@/lib/canvasSurfaces';
import { useMemo, type ComponentType } from 'react';
import { useBoardOnScreen } from '@/lib/canvas/BoardOnScreenContext';
import { CanvasSurfaceRouter, type CanvasSurfaceNodes } from '../CanvasSurfaceRouter';
import { CanvasChatSurface } from '../CanvasChatSurface';
import { CanvasInsightsSurface } from '../CanvasInsightsSurface';
import { CanvasVisitorsSurface } from '../CanvasVisitorsSurface';
import { CanvasOperateSurface } from '../CanvasOperateSurface';
import { CanvasLaunchSurface, type CanvasPlaceDoors } from '../CanvasLaunchSurface';
import { BoardAgentWorld } from './BoardAgentWorld';
import { WorldObjectBar } from '../worldBoard/WorldObjectBar';
import { BoardNoticesProvider } from '../worldBoard/boardNotices';
import { CanvasIdeasSurface } from '../CanvasIdeasSurface';
import { CanvasPageSurface } from '../CanvasPageSurface';
import { CanvasPlaySurface } from '../CanvasPlaySurface';
import { CanvasSiteSurface } from '../CanvasSiteSurface';
import { CanvasFacilitateSurface } from '../CanvasFacilitateSurface';
import { CanvasFormSurface } from '../CanvasFormSurface';
import { CanvasCalendarSurface } from '../CanvasCalendarSurface';
import { CanvasModel3dSurface, CanvasSceneGeneratorPanel, CanvasTimelineSurface, CanvasWorldView, WorldRoomDesignTab } from '../canvasLazyPanels';
import type { CreationNodeData } from '../types';
import type { SceneMovieDraft } from '@/hooks/useCloudScene';
import { useCanvasGraph, useCanvasI18nSlice, useCanvasMenusSlice, useCanvasPromptSlice, useCanvasSurfaceSlice } from '../canvasBoardSlices';
import { useShownBoardName } from '../useShownBoardName';
import { BrainSurfaceProvider } from '../brainSurfaceContext';
import { useCanvasHost } from '../canvasHostContext';
import { useCanvasLensScope, useCanvasSync } from '../canvasRuntimeContext';
import { useCanvasActionGroup, useCanvasSites } from '../canvasActionsContext';
import { useCanvasHandlers } from '../chrome/useCanvasSessionActionHandlers';
import { useCanvasChatComposer, useCanvasChatConversation, useCanvasChatPlacement } from '../canvasChatContext';
import { useCanvasSessionFacts, useCanvasSessionControls } from '../chrome/canvasSessionContext';
import { useSessionDockSlice } from '../chrome/canvasSessionSlices';
import { useObjectChrome } from '../objectTools/useObjectChrome';
import { useExitToBoard } from '../regions/useExitToBoard';
import { lastUserSaid } from './worldPeople';
import { useObjectRename } from './useObjectRename';
import { useObjectView } from './useObjectView';
import { useSurfacePanelView } from './useSurfacePanelView';
import { useWorldOnStage } from './useWorldOnStage';

const NO_SLOT = () => undefined;

interface ObjectScopedProps { data: CreationNodeData; onExit: () => void; onEdit?: (patch: Partial<CreationNodeData>) => void }

/**
 * The runtime that takes the centre: the World, with the open surface in its object panel. Adding a
 * runtime is a key here plus an entry in `canvasSurfaces.ts`. It is handed nothing: where a surface's doors lead and what it is
 * handed are decided here, from the board, the actions and the chat. (The App surface is NOT in this map: it opens in the World's
 * object panel over the still-visible world — the shared `ObjectPanel`, drawn from `objectView`, with the app kept alive by
 * `CanvasObjectPanelRegion` and laid over the panel's page frame, `objectSlot`.) Every other surface the World reads
 * (`canvasWorldReading`) is drawn by that same panel too, as its body (`useSurfacePanelView`): there is ONLY the World, and a
 * surface never replaces it. Only an object opened with no origin (a lens's entry object) is drawn on its own.
 */
export function CanvasSurfaceStage({ objectSlot }: { objectSlot?: (frame: HTMLElement | null) => void } = {}) {
  const onScreen = useBoardOnScreen();
  const worldOnStage = useWorldOnStage();
  const { sessionId } = useCanvasSessionFacts();
  const { hostSurfaces } = useCanvasHost();
  const { connectedAccountGate } = useCanvasSessionControls();
  const { nodes } = useCanvasGraph();
  const { surface, surfaceOrigin, setSurface, exitSurface, setPromptPlacement, surfaceDef } = useCanvasSurfaceSlice();
  const { setShareOpen } = useCanvasMenusSlice();
  const { setPrompt } = useCanvasPromptSlice();
  const { tSocial } = useCanvasI18nSlice();
  const { setDockPanel } = useSessionDockSlice();
  const { surfaceNode, cardsEditable: editable, updateNodeData } = useCanvasSync();
  const { evermindProjectId: projectId, roomSessionApp, sessionApp } = useCanvasLensScope();
  const title = useShownBoardName();
  const intake = useCanvasActionGroup('intake');
  const files = useCanvasActionGroup('files');
  const publishing = useCanvasActionGroup('publishing');
  const resume = useCanvasActionGroup('resume');
  const brain = useCanvasActionGroup('brain');
  const handlers = useCanvasHandlers();
  const { publishSite } = useCanvasSites();
  const { composer } = useCanvasChatComposer();
  const { conversation } = useCanvasChatConversation();
  const { promptInBrainPanel, effectivePromptPlacement } = useCanvasChatPlacement();
  const { appendAtCenter } = intake;
  const { revealObject } = files;
  const { openGamePanel } = publishing;
  const roster = brain.rosterMembers;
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
  /** THE ONE composer while it is docked into the Chat lens (Brain IS the surface); null otherwise, when it floats over the board or sits in the edge dock. */
  const chatComposer = surfaceDef.brainIsSurface && promptInBrainPanel ? composer : null;
  /** The doors Operate and Launch open — panels and rows the canvas already has; publishing is THE ONE site publish flow. */
  const doors: CanvasPlaceDoors = {
    prove: handlers.prove,
    publish: { run: () => publishSite() },
    openListing: publishing.openPublishPanel,
    openReleases: publishing.openReleasesPanel,
    openSocial: () => { if (connectedAccountGate(tSocial('title'))) setDockPanel('social'); },
  };
  /** Put a draft in THE ONE composer (and show it): a closed prompt floats open. Measure ▸ Visitors' "Apply in composer". */
  const composeDraft = (text: string) => { setPrompt(text); if (effectivePromptPlacement === 'closed') setPromptPlacement('float'); };
  /** The object-scoped runtimes' one write, offered only where the edit can land. */
  const editSurfaceNode: { onEdit?: (patch: Partial<CreationNodeData>) => void } = surfaceNode && editable
    ? { onEdit: (patch: Partial<CreationNodeData>) => updateNodeData(surfaceNode.id, patch) }
    : {};
  /**
   * The object-scoped runtimes: each takes the object the surface is ABOUT, the exit and the one write, and is rendered only
   * when an object resolves (`surfaceNode` going null is what the effect above turns back into the board). `extra` is what
   * one runtime adds on top, from the object's id.
   */
  const objectScoped = <P extends ObjectScopedProps>(Surface: ComponentType<P>, extra?: (id: string) => Omit<P, keyof ObjectScopedProps>) => {
    if (!surfaceNode) return null;
    const props = { data: surfaceNode.data, onExit: exitSurface, ...editSurfaceNode, ...extra?.(surfaceNode.id) } as unknown as P;
    return <Surface {...props} />;
  };
  /** The runtimes that also name the object they publish from. */
  const withObjectId = (id: string) => ({ objectId: id });
  const surfaces: CanvasSurfaceNodes = {
    // The AI scene: a `scene` object's generation panel, entered from its card.
    // Object-scoped like the runtimes below, so `surfaceNode` going null is what
    // the effect above turns back into the board.
    scene3d: surfaceNode && surfaceNode.data.kind === 'scene' ? <CanvasSceneGeneratorPanel
      objectId={surfaceNode.id}
      data={surfaceNode.data}
      onExit={exitSurface}
      {...editSurfaceNode}
      // The scene's movie lands on the board as an ordinary `video` object —
      // the real timeline editor, where music and narration are added.
      {...(editable ? { onCreateMovie: (draft: SceneMovieDraft) => { appendAtCenter('video', { title: draft.title, status: 'Draft', videoTimeline: draft.videoTimeline, videoSources: draft.videoSources }); } } : {})}
    /> : null,
    // The zero-object case of this canvas: the same transcript, the same
    // composer (docked as the surface's footer), no board. Objects Brain creates during the conversation land on
    // the board behind it, which is what the footer's live count offers.
    chat: <CanvasChatSurface
      {...conversation}
      composer={chatComposer}
      onOpenBoard={() => setSurface(CANVAS_LANDING_SURFACE)}
      objectCount={nodes.length}
      participants={roster}
    />,
    // The App surface is NOT in this map: it opens in the object panel (below), over the
    // still-visible world, and stays mounted behind it so a site keeps running when closed.
    // What the session is worth, read back. Board-scoped for the same reason
    // `app` is — the metrics are about the whole session, not one card.
    // What is RUNNING (from Run): deployments, releases, the app — see the component.
    operate: <CanvasOperateSurface nodes={nodes} onExit={exitToBoard} onOpenApp={() => setSurface('app')} onOpenReleases={() => doors.openReleases()} />,
    insights: <CanvasInsightsSurface projectId={projectId} onExit={exitToBoard} />,
    // Measure ▸ Visitors — THE Insights home for this board's app (PRD 33 S7),
    // board-scoped like Insights: the app it reads is the board's primary app.
    sessions: <CanvasVisitorsSurface nodes={nodes} onExit={exitToBoard} composeDraft={composeDraft} />,
    // Reach as a PLACE: the Make-it-real doors laid out as sections.
    launch: <CanvasLaunchSurface nodes={nodes} doors={doors} onExit={exitToBoard} />,
    // The idea scratchpad — board-scoped like `insights`. It reads the `idea` cards
    // straight off `nodes` and writes back through the SAME two board mutations every
    // other surface uses, so a captured line is a card on this board and nowhere else.
    // A viewer who cannot edit gets the list with capture disabled, not a missing input.
    ideas: <CanvasIdeasSurface
      nodes={nodes}
      onOpenObject={revealObject}
      onExit={exitToBoard}
      prove={handlers.prove}
      {...(editable ? {
        onCreate: (kind: 'idea' | 'customerInterview' | 'form', data: Partial<CreationNodeData>) => { appendAtCenter(kind, data); },
        onUpdate: updateNodeData,
      } : {})}
    />,
    // The medium runtimes. Each takes the object the surface is ABOUT (see `objectScoped`).
    page: objectScoped(CanvasPageSurface, (id) => ({
      onTailor: (prompt: string) => resume.tailorResumeFromNode(id, prompt),
      onDetach: (patch: Partial<CreationNodeData>) => resume.detachResumeFromNode(id, patch),
      shareActions: {
        create: (kind: 'view' | 'embed') => resume.createResumeShare(id, kind),
        list: () => resume.listResumeShares(id),
        revoke: (shareId: string) => resume.revokeResumeShare(id, shareId),
      },
    })),
    // Shipping opens OVER the surface rather than replacing it: distribution is a panel about a build you are still
    // looking at. Who is on this canvas, and the canvas's OWN invite door — not a second sharing model for games.
    play: objectScoped(CanvasPlaySurface, (id) => ({
      onShip: () => openGamePanel(id),
      players: roster,
      onInvite: () => setShareOpen(true),
      objectId: id,
    })),
    site: objectScoped(CanvasSiteSurface),
    timeline: objectScoped(CanvasTimelineSurface),
    world: objectScoped(CanvasWorldView),
    // A hand-built 3D model: the part of a `model3d` a card cannot draw is the turn.
    model3d: objectScoped(CanvasModel3dSurface),
    // THE ROOM. Same object-scoped shape as the four above, and the same reason
    // for it: a poll's own axis is the people answering it, which is not a thing
    // a ~340px card can be. `objectId` goes down so the published question set
    // points back at the card it came from.
    facilitate: objectScoped(CanvasFacilitateSurface, withObjectId),
    // THE FORM. Twin of facilitate: the card is the draft, this is the room
    // the form is RUN from. Publish/collect/close go through CardActs so Brain
    // and a person cannot disagree about what the card's `questions` mean.
    form: objectScoped(CanvasFormSurface, withObjectId),
    // THE MONTH. It used to be a BOARD surface in the rail — one grid welded to
    // one reading of one board. A calendar is a thing a person can have several
    // of (releases, sends, leave, on-call) and a rail entry is a mode you can
    // only be in one of, so the reading became a value on a `calendar` object and
    // this became the surface that object opens at full size.
    //
    // Note how little the host assembles: the calendar resolves its own source,
    // reads its own window and routes its own writes. That is deliberate — this
    // file is the standing god class, and "know how the calendar fetches" is the
    // kind of knowledge that made it one.
    calendar: objectScoped(CanvasCalendarSurface, () => ({
      nodes,
      onOpenObject: revealObject,
      ...(editable ? { onEditObject: updateNodeData } : {}),
    })),
  };
  const routed = <CanvasSurfaceRouter surface={surface} hostSurfaces={hostSurfaces} surfaces={surfaces} />;
  // Only a host's own World is on stage without a reading: an object opened from nowhere then opens in it as well.
  const worldReading = canvasWorldReading(surface, surfaceOrigin) ?? (worldOnStage ? 'knowledge' : null);
  // In the World every other surface is an object too: the World's ONE object panel draws it over the still-visible world.
  // What it is drawn as is the registry's ONE answer (`canvasWorldOpening`): a World reading is the 3D World itself, no panel.
  const inPanel = worldReading !== null && canvasWorldOpening(surface) === 'panel';
  const panelBody = inPanel ? chrome.face ?? surfaces[surface] ?? null : null;
  const panelView = useSurfacePanelView({ surface, body: panelBody, object: surfaceNode?.data, tools: chrome.tools, onRename: renameSurfaceObject, onClose: exitToBoard });
  // `!worldReading` only narrows the `reading` prop: `worldOnStage` already implies a reading.
  if (!onScreen || !worldOnStage || !worldReading) return routed;
  // The provider is how a Brain card drawn in the World's panel knows whether the conversation is open.
  return <BrainSurfaceProvider value={brain.brainSurface}><BoardNoticesProvider><BoardAgentWorld
      reading={worldReading}
      objectView={objectView ?? panelView}
      roomDesigner={<WorldRoomDesignTab />}
      prompt={surface === 'knowledge' && !promptInBrainPanel ? composer : undefined}
      sessionId={sessionId}
      projectId={projectId}
      workforceKey={roomSessionApp?.id}
      agentsRequest={brain.worldAgentsRequest}
      occupants={brain.roomOccupants}
      selfId={brain.rosterSelfId}
      userSaid={userSaid}
      onExit={exitToBoard}
      composeDraft={composeDraft}
    /></BoardNoticesProvider><WorldObjectBar /></BrainSurfaceProvider>;
}
