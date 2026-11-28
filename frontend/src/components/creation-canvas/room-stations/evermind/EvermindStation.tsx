/*
 * No `'use client'` — imported only by the room's station registry, which is reached
 * through a `dynamic(..., { ssr: false })` import from the canvas.
 */
import { useTranslations } from 'next-intl';
import { EvermindStudioCenter } from '@/components/builder/EvermindStudioCenter';
import { EvermindBrainScene } from '@/components/evermind/EvermindBrainScene';
import { useEvermindRegionNames } from '@/components/evermind/useEvermindRegionNames';
import { useProjectEvermindActivity } from '@/hooks/useProjectEvermindActivity';
import type { RoomStationInstance } from '@/lib/canvas/roomStations';
import { useCanvasBoardBridge } from '../../canvasBoardBridge';
import type { RoomStationModel, RoomStationView } from '../types';
import styles from '../roomStations.module.css';

/**
 * THE EVERMIND BRAIN — an Evermind on the board, standing in the room as a 3D brain
 * whose learning centres light with what it has learned and how it feels right now.
 *
 * Entitlement: anyone who can see the board sees the model on it. The brain reads the
 * project it is attached to (`resourceId`, set by `roomStations.ts`) through the ONE
 * live read (`useProjectEvermindActivity`); a blueprint on a draft canvas has nothing
 * to read and stands dormant — which is the truth about it, not an error.
 *
 * Its panel shows the Studio's Knowledge Map beside its Learnings,
 * the same component the Studio mounts, so the room adds no third account of it.
 */

/** The project this brain learns for — only on a saved board, only once attached. */
function useStationProject(instance: RoomStationInstance): number | null {
  const board = useCanvasBoardBridge();
  if (board?.persistence !== 'server' || !instance.resourceId) return null;
  const id = Number(instance.resourceId);
  return Number.isSafeInteger(id) && id > 0 ? id : null;
}

function useEvermindStationModel(instance: RoomStationInstance): RoomStationModel | null {
  const t = useTranslations('roomStations.evermind');
  const board = useCanvasBoardBridge();
  const { data } = useProjectEvermindActivity(useStationProject(instance));
  const names = useEvermindRegionNames();
  if (!board) return null;
  return {
    title: instance.title || t('title'),
    summary: data?.seeded ? t('summaryLive', { count: data.contributions, version: data.version }) : t('summaryBlueprint'),
    body: <EvermindBrainScene data={data} names={names} />,
  };
}

function EvermindStationPanel({ instance }: { instance: RoomStationInstance }) {
  const t = useTranslations('roomStations.evermind');
  const projectId = useStationProject(instance);
  return (
    <div className={styles.panel} data-testid="evermind-station-panel">
      {projectId == null && <p className={styles.insight}>{t('blueprintHint')}</p>}
      <EvermindStudioCenter projectId={projectId} />
    </div>
  );
}

export const evermindStationView: RoomStationView = {
  useModel: (instance) => useEvermindStationModel(instance),
  Panel: EvermindStationPanel,
};
