import { CanvasDockContent } from './CanvasDockContent';
import styles from '../styles/surfaces.module.css';
import { CanvasWorldSurface } from '../canvasLazyPanels';
import type { CanvasWorldSurfaceProps } from '../CanvasWorldSurface';
import { useTranslations } from 'next-intl';
import { boardCanvasSurfaces } from '@/lib/canvasSurfaces';
import { useCanvasGraph, useCanvasSurfaceSlice, useCanvasViewSlice } from '../canvasBoardSlices';
import { creationObjectSurface } from '../creationObjectSurfaces';
import { useCanvasSessionControls } from '../chrome/canvasSessionContext';
import { useSessionDockSlice } from '../chrome/canvasSessionSlices';
import { useCanvasHandlers } from '../chrome/useCanvasSessionActionHandlers';
import type { CanvasDockPanel } from '../CanvasBoardMenuBody';

interface Destination {
  id: string;
  title: string;
  open(): void;
}

/** Resolve doors against the currently open board and the same action handlers as its menus. */
export function BoardAgentWorld(props: CanvasWorldSurfaceProps) {
  const t = useTranslations('creationCanvas');
  const ads = useTranslations('canvas.ads');
  const environments = useTranslations('environments');
  const { title } = useCanvasViewSlice();
  const { nodes } = useCanvasGraph();
  const { setSurface, surfaceTarget } = useCanvasSurfaceSlice();
  const { dockPanel, setDockPanel } = useSessionDockSlice();
  const { connectedAccountGate } = useCanvasSessionControls();
  const handlers = useCanvasHandlers();
  const destinations: Destination[] = boardCanvasSurfaces()
    .filter(({ id }) => id !== 'knowledge' && id !== 'chat')
    .map(({ id }) => ({
      id: 'canvas:' + id,
      title: t(`surface.${id}.label` as 'surface.graph.label'),
      open: () => setSurface(id, null, 'knowledge'),
    }));
  for (const node of nodes) {
    const surface = creationObjectSurface(node.data.kind);
    if (surface) destinations.push({
      id: 'object:' + node.id,
      title: node.data.title || t(`surface.${surface}.label` as 'surface.page.label'),
      open: () => setSurface(surface, node.id, 'knowledge'),
    });
  }
  const docks: Array<[CanvasDockPanel, string, boolean]> = [
    ['files', t('files.title'), false], ['outline', t('canvasOutline'), false],
    ['environments', environments('title'), false], ['miro', t('miro.title'), true],
    ['social', t('social.title'), true], ['ads', ads('title'), true],
  ];
  for (const [id, title, connected] of docks) destinations.push({
    id: 'dock:' + id, title, open: () => { if (!connected || connectedAccountGate(title)) setDockPanel(id); },
  });
  if (handlers.present) destinations.push({ id: 'tour', title: t('presentSequence'), open: handlers.present.run });
  return (
    <CanvasWorldSurface
      {...props}
      siteName={title}
      agentId={surfaceTarget ?? undefined}
      places={destinations}
      onPlace={id => destinations.find(place => place.id === id)?.open()}
      placeContent={dockPanel ? <div className={styles.worldDock}><CanvasDockContent /></div> : undefined}
    />
  );
}
