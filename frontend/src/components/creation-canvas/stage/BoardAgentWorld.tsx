import { useCallback, useMemo, useState } from 'react';
import { CanvasDockContent } from './CanvasDockContent';
import styles from '../styles/surfaces.module.css';
import { CanvasWorldSurface } from '../canvasLazyPanels';
import type { CanvasWorldSurfaceProps } from '../CanvasWorldSurface';
import { useTranslations } from 'next-intl';
import { boardCanvasSurfaces } from '@/lib/canvasSurfaces';
import { useCanvasGraph, useCanvasSurfaceSlice, useCanvasViewSlice } from '../canvasBoardSlices';
import { useCanvasLensScope } from '../canvasRuntimeContext';
import { creationObjectSurface } from '../creationObjectSurfaces';
import { useCanvasSessionControls } from '../chrome/canvasSessionContext';
import { useSessionDockSlice } from '../chrome/canvasSessionSlices';
import { useCanvasHandlers } from '../chrome/useCanvasSessionActionHandlers';
import type { CanvasDockPanel } from '../CanvasBoardMenuBody';
import { SURFACE_LANDMARKS, TOUR_LANDMARK, type AgentWorldLandmark, type WorldRoom } from '@builderforce/knowledge-graph-view';
import { RoomDesignProvider, useRoomDesign } from '../room/useRoomDesign';
import { creationObjectName } from '../creationObjectRegistry';
import { openAppPanel } from '../chrome/openAppPanel';
import { useBoardCardPanelView } from './useBoardCardPanelView';
import { useObjectRename } from './useObjectRename';
import { objectPlaceId, useWorldPresentationPanel } from './useWorldPresentationPanel';

const CARD_LANDMARK: AgentWorldLandmark = 'card';
const TERMINAL_LANDMARK: AgentWorldLandmark = 'terminal';

interface Destination {
  id: string;
  title: string;
  /** Opens in this World's own card panel (`cardView`); every other place closes that card first. */
  inPanel?: true;
  /** Absent for a connector dock: a panel, never a world object. */
  landmark?: AgentWorldLandmark;
  open(): void;
}

/** Resolve doors against the currently open board and the same action handlers as its menus. */
export function BoardAgentWorld(props: CanvasWorldSurfaceProps & { reading: 'room' | 'knowledge'; background?: boolean }) {
  const t = useTranslations('creationCanvas');
  const ads = useTranslations('canvas.ads');
  const environments = useTranslations('environments');
  const { title } = useCanvasViewSlice();
  const { nodes } = useCanvasGraph();
  const { setSurface } = useCanvasSurfaceSlice();
  const { dockPanel, setDockPanel } = useSessionDockSlice();
  const { connectedAccountGate, canRun } = useCanvasSessionControls();
  const handlers = useCanvasHandlers();
  const { sessionApp, showApp } = useCanvasLensScope();
  const { apps, selectApp, startNewApp } = sessionApp;
  const appWorkspaceId = sessionApp.app?.store.id ?? null;
  const tApp = useTranslations('creationCanvas.surface.app');
  // A board card the card IS the object of (no authoring surface) lies flat on the ground; opening it draws its own face in
  // the World's ONE object panel, over the still-visible world. Opening any other place closes it.
  const [openCardId, setOpenCardId] = useState<string | null>(null);
  const openCard = nodes.find(node => node.id === openCardId) ?? null;
  const closeCard = useCallback(() => setOpenCardId(null), []);
  const renameFor = useObjectRename();
  const renameCard = useMemo(() => renameFor(openCardId), [renameFor, openCardId]);
  const cardView = useBoardCardPanelView(openCard, closeCard, renameCard);
  // The HQ room in the world is the board's room: the Room designer's design, written through the same one writer. Read
  // ONCE here and provided below, so the Room designer the World hosts (`roomDesigner`) shares this reading.
  const roomDesign = useRoomDesign();
  const tRoom = useTranslations('creationCanvas.surface.room.design');
  const room = useMemo<WorldRoom>(() => ({
    design: roomDesign.design,
    ...(roomDesign.editable && { onChange: roomDesign.change }),
    pieceName: (piece) => tRoom(`kind.${piece.kind}` as 'kind.chair'),
  }), [roomDesign.design, roomDesign.editable, roomDesign.change, tRoom]);
  const destinations = useMemo(() => {
    const destinations: Destination[] = boardCanvasSurfaces()
      .filter(({ id }) => id !== props.reading)
      .map(({ id }) => (id === 'app' && apps.length > 0 ? {
        // Apps made: each stands as its own kiosk (below); this one makes another, straight from the choice of what to make.
        id: 'canvas:' + id,
        title: t('surface.app.newApp'),
        landmark: SURFACE_LANDMARKS[id],
        open: () => { startNewApp(); setSurface(id, null, props.reading); },
      } : {
        id: 'canvas:' + id,
        title: t(`surface.${id}.label` as 'surface.graph.label'),
        landmark: SURFACE_LANDMARKS[id],
        open: () => setSurface(id, null, props.reading),
      }));
    for (const node of nodes) {
      const surface = creationObjectSurface(node.data.kind);
      destinations.push(surface ? {
        id: objectPlaceId(node.id),
        title: node.data.title || t(`surface.${surface}.label` as 'surface.page.label'),
        landmark: SURFACE_LANDMARKS[surface],
        open: () => setSurface(surface, node.id, props.reading),
      } : {
        // The card IS the object: it lies on the ground and opens in the object panel (`cardView`).
        id: objectPlaceId(node.id),
        inPanel: true,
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
      id: 'canvas:terminal', title: tApp('terminal'), landmark: TERMINAL_LANDMARK,
      open: () => openAppPanel(appWorkspaceId, showApp, 'terminal'),
    });
    const docks: Array<[CanvasDockPanel, string, boolean]> = [
      ['files', t('files.title'), false], ['outline', t('canvasOutline'), false],
      ['environments', environments('title'), false], ['miro', t('miro.title'), true],
      ['social', t('social.title'), true], ['ads', ads('title'), true],
    ];
    for (const [id, title, connected] of docks) destinations.push({
      id: 'dock:' + id, title, open: () => { if (!connected || connectedAccountGate(title)) setDockPanel(id); },
    });
    if (handlers.present) destinations.push({ id: 'tour', title: t('presentSequence'), landmark: TOUR_LANDMARK, open: handlers.present.run });
    return destinations;
  }, [ads, appWorkspaceId, connectedAccountGate, environments, handlers.present, nodes, apps, props.reading, selectApp, setDockPanel, setSurface, showApp, startNewApp, t, tApp]);
  // THE ONE open of a place, whoever asks: a click in the world, its plate, its Open chip, or the presentation's step.
  const openPlace = (id: string) => {
    const place = destinations.find(candidate => candidate.id === id);
    if (!place?.inPanel) closeCard();
    place?.open();
  };
  useWorldPresentationPanel(openPlace);
  return (
    <RoomDesignProvider value={roomDesign}>
      <div className={styles.worldHost}>
        <CanvasWorldSurface
          {...props}
          canRun={canRun}
          room={room}
          siteName={title}
          places={destinations}
          objectView={cardView ?? props.objectView}
          onPlace={openPlace}
          placeContent={dockPanel ? <div className={styles.worldDock}><CanvasDockContent /></div> : undefined}
        />
      </div>
    </RoomDesignProvider>
  );
}
