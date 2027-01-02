import { useCallback, useEffect, useMemo } from 'react';
import styles from '../styles/surfaces.module.css';
import { CanvasWorldSurface, HostedWorldSurface, WorldRoomDesignTab } from '../canvasLazyPanels';
import { useHostWorldPorts } from '../hostWorld/hostWorldContext';
import type { CanvasWorldSurfaceProps } from '../CanvasWorldSurface';
import { useTranslations } from 'next-intl';
import { useCanvasGraph, useCanvasRevisionSlice, useCanvasSurfaceSlice } from '../canvasBoardSlices';
import { useShownBoardName } from '../useShownBoardName';
import { useCanvasLensScope, useCanvasSync } from '../canvasRuntimeContext';
import { useCanvasActionGroup, type CanvasActions } from '../canvasActionsContext';
import { creationObjectSurface } from '../creationObjectSurfaces';
import { useCanvasSessionControls, useCanvasSessionFacts } from '../chrome/canvasSessionContext';
import { useSessionDockSlice } from '../chrome/canvasSessionSlices';
import { useCanvasHandlers } from '../chrome/useCanvasSessionActionHandlers';
import { openCanvasDock, useCanvasDockTitle } from '../canvasDocks';
import { notOffered, SURFACE_LANDMARKS, TOUR_LANDMARK, type AgentWorldLandmark, type AgentWorldRow } from '@builderforce/knowledge-graph-view';
import { BoardWorldRoomProvider, privatePlaceIds, useBoardWorldRoom } from '../room/boardWorldRoom';
import { useWorldAround } from '../room/useWorldAround';
import { creationObjectName } from '../creationObjectRegistry';
import { openAppPanel } from '../chrome/openAppPanel';
import { CanvasTwilioNotice } from '../chrome/CanvasTwilioNotice';
import { SessionDetails } from '../chrome/SessionDetails';
import { SessionShare } from '../chrome/SessionHeaderParts';
import { BoardPlaceProvider, useBoardExtent, useBoardMarks } from '../worldBoard/boardPlace';
import { useWorldEditing } from '../worldBoard/useWorldEditing';
import { useWorldGround } from '../worldBoard/useWorldGround';
import { createPeopleStore, WorldPeopleFeed } from '../worldBoard/WorldPeopleFeed';
import { WorldObjectBar } from '../worldBoard/WorldObjectBar';
import { useWorldViewsPlace } from '../worldBoard/worldViewsSlot';
import { usePhaseGhost } from '../phase/PhaseGhostCard';
import { useCanvasInterior } from '../interior/useCanvasInterior';
import { useBoardCardPanelView } from './useBoardCardPanelView';
import { useCanvasThemedView } from './useCanvasThemedView';
import { useDockPanelView } from './useDockPanelView';
import { useObjectRename } from './useObjectRename';
import { useWorldPresentationPanel } from './useWorldPresentationPanel';
import { useEveryWorldPlaces } from './everyWorldPlaces';
import { useBoardPlaceAsked } from '@/lib/canvas/boardPlaceAsked';
import { useSessionChatAsked } from '@/lib/canvas/sessionChatAsked';
import { boardModelFile } from '@/lib/canvas/boardModelFile';
import { TERMINAL_PLACE_ID, objectPlaceId } from '@/lib/canvas/worldPlaceIds';
import { idsKey, idsOfKey, type WorldToolPlaces } from '@/lib/brain/worldToolPlace';

/** What a host that draws the World takes from the board for it: the bar at its foot (and Twilio's setup while it is needed), and Share for its header. */
const HOSTED = {
  tools: <><WorldObjectBar hosted /><CanvasTwilioNotice /></>,
  share: <SessionShare />,
};

const CARD_LANDMARK: AgentWorldLandmark = 'card';
const TERMINAL_LANDMARK: AgentWorldLandmark = 'terminal';

interface Destination {
  id: string;
  title: string;
  /**
   * Opens in this World's own object panel: a board card (`cardView`) or a connector dock (`dockView`). Opening any place closes
   * the other one of these first, so one object is open at a time.
   */
  panel?: 'card' | 'dock';
  /** Where it stands in the world: every place is an object there, so there is no menu of places. */
  landmark: AgentWorldLandmark;
  /** A 3D model's own file, which stands on its plinth. */
  model?: AgentWorldRow['model'];
  open(): void;
}

type BoardAgentWorldProps = CanvasWorldSurfaceProps & { reading: 'room' | 'knowledge'; background?: boolean };

/** The board in the World, its objects inside its session's area. */
export function BoardAgentWorld(props: BoardAgentWorldProps) {
  const { nodes } = useCanvasGraph();
  const extent = useBoardExtent(nodes), marks = useBoardMarks(nodes);
  const loaded = useCanvasSync().boardLoaded === true;
  const { revision } = useCanvasRevisionSlice(), { persistence } = useCanvasSessionFacts();
  return (
    <BoardPlaceProvider sessionId={props.sessionId} extent={extent} marks={marks} loaded={loaded} {...(persistence === 'server' && { revision })}>
      <PlacedBoardWorld {...props} />
    </BoardPlaceProvider>
  );
}

/** Resolve doors against the currently open board and the same action handlers as its menus. */
function PlacedBoardWorld(props: BoardAgentWorldProps) {
  const t = useTranslations('creationCanvas');
  const title = useShownBoardName();
  // The objects on show, and where each stands on the ground: a hidden one is not listed here either.
  const { nodes, standOnGround } = useWorldGround();
  // What is open in the side panel over the surface has ONE owner, the session (`useCanvasDockPanel`): a card or a dock, never both.
  const { dockPanel, setDockPanel, openCardId, setOpenCardId, outlineHighlightIds } = useSessionDockSlice();
  const people = useMemo(() => createPeopleStore(), []);
  const ghost = usePhaseGhost(nodes);
  const editing = useWorldEditing(nodes, { people, sign: ghost.sign, highlighted: dockPanel === 'outline' ? outlineHighlightIds : null });
  const interior = useCanvasInterior(nodes, props.projectId);
  const { setSurface } = useCanvasSurfaceSlice();
  const { connectedAccountGate, canRun } = useCanvasSessionControls();
  const handlers = useCanvasHandlers();
  // Undefined where the board publishes no actions: a Brain object then opens as any other card does.
  const openBrainDock = (useCanvasActionGroup('interaction') as CanvasActions['interaction'] | undefined)?.openBrainDock;
  // Set where the host draws the World itself: the same World is then handed to it (`HostedWorldSurface`).
  const openChat = useHostWorldPorts()?.openChat;
  useSessionChatAsked(props.sessionId, openChat ?? openBrainDock);
  const { sessionApp, showApp } = useCanvasLensScope();
  const { apps, selectApp, startNewApp } = sessionApp;
  const appWorkspaceId = sessionApp.app?.store.id ?? null;
  // Where an agent's canvas-tool call stands it: each app's kiosk, each board object, and the Terminal kiosk while there is
  // one. Keyed on the ids alone, so moving or editing a node never refolds the World (`useWorldRun` re-folds on `placeOf`).
  const appKey = idsKey(apps.map(app => app.nodeId));
  const objectKey = idsKey(nodes.map(node => node.id));
  const terminal = appWorkspaceId !== null;
  const toolPlaces = useMemo<WorldToolPlaces>(() => ({ appNodeIds: idsOfKey(appKey), objectIds: idsOfKey(objectKey), terminal }), [appKey, objectKey, terminal]);
  const tApp = useTranslations('creationCanvas.surface.app');
  // A board card the card IS the object of (no authoring surface) lies flat on the ground; opening it draws its own face in
  // the World's ONE object panel, over the still-visible world. Opening any other place closes it.
  const openCard = nodes.find(node => node.id === openCardId) ?? null;
  const closeCard = useCallback(() => setOpenCardId(null), [setOpenCardId]);
  // A deleted card closes for good: undoing the delete brings the card back, not its panel.
  const openCardGone = openCardId !== null && openCard === null;
  useEffect(() => { if (openCardGone) closeCard(); }, [closeCard, openCardGone]);
  const renameFor = useObjectRename();
  const renameCard = useMemo(() => renameFor(openCardId), [renameFor, openCardId]);
  const cardView = useBoardCardPanelView(openCard, closeCard, renameCard);
  // The connector docks (`CANVAS_DOCKS`), each its landmark's name; the open one's panel is the object panel's body (`dockView`).
  const dockTitle = useCanvasDockTitle();
  const closeDock = useCallback(() => setDockPanel(null), [setDockPanel]);
  const dockView = useDockPanelView(dockPanel ? dockTitle(dockPanel) : null, closeDock);
  // Every panel view is handed to the World here, so each one keeps the canvas palette in full screen.
  const objectView = useCanvasThemedView(cardView ?? dockView ?? props.objectView);
  // The HQ room in the world is the board's room: the Room designer's design, written through the same one writer. Read
  // ONCE here and provided below, so the Room designer the World hosts (`roomDesigner`) shares this reading.
  const worldRoom = useBoardWorldRoom();
  const around = useWorldAround(props.sessionId, editing);
  const every = useEveryWorldPlaces(props.reading, openChat !== undefined);
  const destinations = useMemo(() => {
    const destinations: Destination[] = every.surfaces
      .map(({ surface, ...place }) => (surface === 'app' && apps.length > 0 ? {
        // Apps made: each stands as its own kiosk (below); this one makes another, straight from the choice of what to make.
        ...place,
        title: t('surface.app.newApp'),
        open: () => { startNewApp(); setSurface(surface, null, props.reading); },
      } : { ...place, open: () => setSurface(surface, null, props.reading) }));
    // One place id names one place: an app's node stands as its kiosk (below), never as a second place under the same id.
    const appNodeIds = new Set(apps.map(app => app.nodeId));
    for (const node of nodes) {
      if (appNodeIds.has(node.id)) continue;
      const surface = creationObjectSurface(node.data.kind);
      const file = boardModelFile(node.data);
      destinations.push(surface ? {
        id: objectPlaceId(node.id),
        title: node.data.title || t(`surface.${surface}.label` as 'surface.page.label'),
        landmark: SURFACE_LANDMARKS[surface],
        ...(file && { model: file }),
        open: () => setSurface(surface, node.id, props.reading),
      } : node.data.kind === 'chat' && (openChat || openBrainDock) ? {
        // The Brain object opens the conversation itself, never a second reading of it in the panel.
        id: objectPlaceId(node.id),
        title: creationObjectName(node.data),
        landmark: CARD_LANDMARK,
        open: () => { if (openChat) openChat(node.id); else openBrainDock?.(); },
      } : {
        // The card IS the object: it lies on the ground and opens in the object panel (`cardView`).
        id: objectPlaceId(node.id),
        panel: 'card',
        title: creationObjectName(node.data),
        landmark: CARD_LANDMARK,
        open: () => setOpenCardId(node.id),
      });
    }
    // Every app made on this board: its own kiosk, opening that app (no app yet ⇒ App above opens the choice of what to make).
    for (const app of apps) destinations.push({
      id: objectPlaceId(app.nodeId),
      title: app.title,
      landmark: SURFACE_LANDMARKS.app,
      open: () => { selectApp(app.nodeId); setSurface('app', null, props.reading); },
    });
    // The Terminal kiosk: the session app's terminal, opened in the App's object panel (the Ctrl+` door, `openAppPanel`).
    if (appWorkspaceId) destinations.push({
      id: TERMINAL_PLACE_ID, title: tApp('terminal'), landmark: TERMINAL_LANDMARK,
      open: () => openAppPanel(appWorkspaceId, showApp, 'terminal'),
    });
    // Each connector dock opens its panel in the object panel (`dockView`).
    for (const { dock, ...place } of every.docks) {
      destinations.push({ ...place, panel: 'dock', open: () => { openCanvasDock(dock, place.title, connectedAccountGate, setDockPanel); } });
    }
    if (handlers.present) destinations.push({ id: 'tour', title: t('presentSequence'), landmark: TOUR_LANDMARK, open: handlers.present.run });
    return destinations;
  }, [appWorkspaceId, connectedAccountGate, every, handlers.present, nodes, openBrainDock, openChat, apps, props.reading, selectApp, setDockPanel, setOpenCardId, setSurface, showApp, startNewApp, t, tApp]);
  const places = useMemo(() => standOnGround(destinations), [destinations, standOnGround]);
  // THE ONE open of a place, whoever asks: a click in the world, its plate, its Open chip, or the presentation's step. Opening a
  // place closes the card or dock the panel showed unless it is that same kind of place (which replaces it).
  const openPlace = (id: string) => {
    const place = destinations.find(candidate => candidate.id === id);
    if (place?.panel !== 'card') closeCard();
    if (place?.panel !== 'dock' && dockPanel) closeDock();
    place?.open();
  };
  useWorldPresentationPanel(openPlace);
  // A place pressed in the whole World, which this session was entered to open.
  useBoardPlaceAsked(props.sessionId, openPlace);
  /** Puts away whatever the board has open: a card, a dock, or a surface in the object panel. */
  const closePlace = () => {
    closeCard();
    if (dockPanel) closeDock();
    if (!cardView && !dockView && props.objectView) props.onExit?.();
  };
  const privatePlaces = useMemo(() => (openChat ? privatePlaceIds(nodes) : undefined), [nodes, openChat]);
  // The session's name in the header opens its details; full screen stands with the other ways to look (the World's right edge).
  // A host that draws the World itself gets the bar with it; on the web the bar stands over the canvas (`CanvasSurfaceStage`).
  const inHost = openChat !== undefined;
  // Either way the bar has the World's views.
  const views = useWorldViewsPlace();
  const session = useMemo(() => ({ name: title, details: <SessionDetails />, ...(views && { views }), ...(inHost && HOSTED) }), [title, views, inHost]);
  const wide = handlers.fullscreen;
  const shown = {
    ...props, canRun, room: worldRoom.room, siteName: title, places, interior, toolPlaces, objectView, onPlace: openPlace, onClosePlace: closePlace, privatePlaces, session,
    ...(wide && wide.available !== false && { fullScreen: { on: wide.active ?? false, toggle: wide.run } }),
  };
  return (
    <BoardWorldRoomProvider value={worldRoom} places={places} nodes={nodes} around={around}>
      <div className={openChat ? undefined : styles.worldHost}>
        {openChat
          // A board that publishes no actions could not be set up to be worked on.
          ? <HostedWorldSurface {...shown} editing={editing ?? notOffered('failed')} roomDesigner={props.roomDesigner ?? <WorldRoomDesignTab />} />
          : <CanvasWorldSurface {...shown} editing={editing} />}
        <WorldPeopleFeed store={people} />
        {ghost.card}
      </div>
    </BoardWorldRoomProvider>
  );
}
