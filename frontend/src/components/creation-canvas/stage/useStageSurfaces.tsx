import type { ComponentType } from 'react';
import type { SceneMovieDraft } from '@/hooks/useCloudScene';
import { CANVAS_LANDING_SURFACE } from '@/lib/canvasSurfaces';
import { useCanvasActionGroup, useCanvasSites } from '../canvasActionsContext';
import { useCanvasGraph, useCanvasI18nSlice, useCanvasMenusSlice, useCanvasSurfaceSlice } from '../canvasBoardSlices';
import { CanvasCalendarSurface } from '../CanvasCalendarSurface';
import { useCanvasChatComposer, useCanvasChatConversation, useCanvasChatPlacement } from '../canvasChatContext';
import { CanvasChatSurface } from '../CanvasChatSurface';
import { CanvasFacilitateSurface } from '../CanvasFacilitateSurface';
import { CanvasFormSurface } from '../CanvasFormSurface';
import { CanvasIdeasSurface } from '../CanvasIdeasSurface';
import { CanvasInsightsSurface } from '../CanvasInsightsSurface';
import { CanvasLaunchSurface, type CanvasPlaceDoors } from '../CanvasLaunchSurface';
import { CanvasModel3dSurface, CanvasSceneGeneratorPanel, CanvasTimelineSurface, CanvasWorldView } from '../canvasLazyPanels';
import { CanvasOperateSurface } from '../CanvasOperateSurface';
import { CanvasPageSurface } from '../CanvasPageSurface';
import { CanvasPlaySurface } from '../CanvasPlaySurface';
import { useCanvasLensScope, useCanvasSync } from '../canvasRuntimeContext';
import { CanvasSiteSurface } from '../CanvasSiteSurface';
import type { CanvasSurfaceNodes } from '../CanvasSurfaceRouter';
import { CanvasVisitorsSurface } from '../CanvasVisitorsSurface';
import { useCanvasSessionControls } from '../chrome/canvasSessionContext';
import { useSessionDockSlice } from '../chrome/canvasSessionSlices';
import { useCanvasHandlers } from '../chrome/useCanvasSessionActionHandlers';
import type { CreationNodeData } from '../types';

interface ObjectScopedProps { data: CreationNodeData; onExit: () => void; onEdit?: (patch: Partial<CreationNodeData>) => void }

/** The doors Operate and Launch open — panels and rows the canvas already has; publishing is THE ONE site publish flow. */
function usePlaceDoors(): CanvasPlaceDoors {
  const { connectedAccountGate } = useCanvasSessionControls();
  const { tSocial } = useCanvasI18nSlice();
  const { setDockPanel } = useSessionDockSlice();
  const { openPublishPanel, openReleasesPanel } = useCanvasActionGroup('publishing');
  const { prove } = useCanvasHandlers();
  const { publishSite } = useCanvasSites();
  return {
    prove,
    publish: { run: () => publishSite() },
    openListing: openPublishPanel,
    openReleases: openReleasesPanel,
    openSocial: () => { if (connectedAccountGate(tSocial('title'))) setDockPanel('social'); },
  };
}

/**
 * The object-scoped runtimes: each takes the object the surface is ABOUT, the exit and the one write (offered only where the edit can
 * land), and is rendered only when an object resolves. `extra` is what one runtime adds on top, from the object's id.
 */
function useObjectScoped() {
  const { exitSurface } = useCanvasSurfaceSlice();
  const { surfaceNode, cardsEditable, updateNodeData } = useCanvasSync();
  const drawScoped = <P extends ObjectScopedProps>(Surface: ComponentType<P>, extra?: (id: string) => Omit<P, keyof ObjectScopedProps>) => {
    if (!surfaceNode) return null;
    const { id, data } = surfaceNode;
    const edit = cardsEditable ? { onEdit: (patch: Partial<CreationNodeData>) => updateNodeData(id, patch) } : {};
    const props = { data, onExit: exitSurface, ...edit, ...extra?.(id) } as unknown as P;
    return <Surface {...props} />;
  };
  return drawScoped;
}

/** What an object-scoped runtime adds when it names the object it publishes from. */
const withObjectId = (id: string) => ({ objectId: id });

/**
 * What each surface is drawn as, with what it is handed: from the board, the actions and the chat. Adding a runtime is a key here plus
 * an entry in `canvasSurfaces.ts`. The App surface is NOT in this map: it opens in the object panel, over the still-visible world, and
 * stays mounted behind it so a site keeps running when closed (`CanvasSurfaceStage`).
 */
export function useStageSurfaces({ exitToBoard, composeDraft }: { exitToBoard: () => void; composeDraft: (text: string) => void }): CanvasSurfaceNodes {
  const { nodes } = useCanvasGraph();
  const { setSurface, surfaceDef } = useCanvasSurfaceSlice();
  const { setShareOpen } = useCanvasMenusSlice();
  const { surfaceNode, cardsEditable: editable, updateNodeData } = useCanvasSync();
  const { evermindProjectId: projectId } = useCanvasLensScope();
  const { appendAtCenter } = useCanvasActionGroup('intake');
  const { revealObject } = useCanvasActionGroup('files');
  const { openGamePanel } = useCanvasActionGroup('publishing');
  const resume = useCanvasActionGroup('resume');
  const { rosterMembers: roster } = useCanvasActionGroup('brain');
  const { composer } = useCanvasChatComposer();
  const { conversation } = useCanvasChatConversation();
  const { promptInBrainPanel } = useCanvasChatPlacement();
  const doors = usePlaceDoors();
  const objectScoped = useObjectScoped();
  return {
    // The AI scene: a `scene` object's generation panel, entered from its card.
    scene3d: surfaceNode?.data.kind === 'scene' ? objectScoped(CanvasSceneGeneratorPanel, (id) => ({
      objectId: id,
      // The scene's movie lands on the board as an ordinary `video` object —
      // the real timeline editor, where music and narration are added.
      ...(editable ? { onCreateMovie: (draft: SceneMovieDraft) => { appendAtCenter('video', { title: draft.title, status: 'Draft', videoTimeline: draft.videoTimeline, videoSources: draft.videoSources }); } } : {}),
    })) : null,
    // The zero-object case of this canvas: the same transcript, no board. Objects Brain creates during the conversation land on
    // the board behind it, which is what the footer's live count offers. Its footer is THE ONE composer while that is docked into
    // the Chat lens (Brain IS the surface); null otherwise, when it floats over the board or sits in the edge dock.
    chat: <CanvasChatSurface
      {...conversation}
      composer={surfaceDef.brainIsSurface && promptInBrainPanel ? composer : null}
      onOpenBoard={() => setSurface(CANVAS_LANDING_SURFACE)}
      objectCount={nodes.length}
      participants={roster}
    />,
    // What is RUNNING (from Run): deployments, releases, the app — see the component.
    operate: <CanvasOperateSurface nodes={nodes} onExit={exitToBoard} onOpenApp={() => setSurface('app')} onOpenReleases={() => doors.openReleases()} />,
    // What the session is worth, read back. Board-scoped: the metrics are about the whole session, not one card.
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
      prove={doors.prove}
      {...(editable ? {
        onCreate: (kind: 'idea' | 'customerInterview' | 'form', data: Partial<CreationNodeData>) => { appendAtCenter(kind, data); },
        onUpdate: updateNodeData,
      } : {})}
    />,
    // The medium runtimes. Each takes the object the surface is ABOUT (see `useObjectScoped`).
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
    // THE ROOM: a poll's own axis is the people answering it, which is not a thing
    // a ~340px card can be. `objectId` goes down so the published question set
    // points back at the card it came from.
    facilitate: objectScoped(CanvasFacilitateSurface, withObjectId),
    // THE FORM. Twin of facilitate: the card is the draft, this is the room
    // the form is RUN from. Publish/collect/close go through CardActs so Brain
    // and a person cannot disagree about what the card's `questions` mean.
    form: objectScoped(CanvasFormSurface, withObjectId),
    // THE MONTH: what a `calendar` object opens at full size. A person can have several of them (releases, sends, leave,
    // on-call). It resolves its own source, reads its own window and routes its own writes, so little is assembled here.
    calendar: objectScoped(CanvasCalendarSurface, () => ({
      nodes,
      onOpenObject: revealObject,
      ...(editable ? { onEditObject: updateNodeData } : {}),
    })),
  };
}
