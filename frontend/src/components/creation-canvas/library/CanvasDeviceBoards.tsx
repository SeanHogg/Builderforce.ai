// No `'use client'`: imported only by client components, so it is already on the client side of the boundary.

import { useMemo, useState } from 'react';
import { useTranslations } from 'next-intl';
import { useBrowserOnline } from '@/hooks/useBrowserOnline';
import { CanvasAppFilterBar } from './CanvasAppFilterBar';
import { CanvasCardList } from './CanvasCardList';
import { filterByStage, type CanvasAppFilter } from './canvasAppFilter';
import { useDeviceBoardCards } from './useDeviceBoardCards';
import styles from './CanvasLibraryHome.module.css';

/**
 * "On this device": every board this device holds (a guest's, a no-workspace account's, the
 * workspace's own), each opened on its board — from the device shell while offline — with a count
 * and an All / Making / Live filter over each board's arc stage. Nothing until there is one. The
 * canvas library (`app/create/CanvasLibraryClient`) shows it exactly where the workspace library
 * (`CreationLibraryPanel`, which has the same filter) cannot list boards: signed out, signed in
 * without a workspace, or offline.
 */
export function CanvasDeviceBoards() {
  const t = useTranslations('canvasLibrary.home');
  const tLibrary = useTranslations('canvasLibrary');
  const cards = useDeviceBoardCards();
  const online = useBrowserOnline();
  const [filter, setFilter] = useState<CanvasAppFilter>('all');
  const visible = useMemo(() => filterByStage(cards, filter), [cards, filter]);
  if (cards.length === 0) return null;
  return (
    <>
      {!online && <p role="status" className={styles.notice}>{tLibrary('offlineNotice')}</p>}
      <CanvasCardList
        id="canvas-device-boards-title"
        title={t('deviceBoards')}
        cards={visible}
        showCount
        emptyText={t('filterEmpty')}
        action={<CanvasAppFilterBar value={filter} onChange={setFilter} />}
      />
    </>
  );
}
