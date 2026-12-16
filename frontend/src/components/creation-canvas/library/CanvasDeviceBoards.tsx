// No `'use client'`: imported only by client components, so it is already on the client side of the boundary.

import { useMemo, useState } from 'react';
import { useTranslations } from 'next-intl';
import { useBrowserOnline } from '@/hooks/useBrowserOnline';
import { ViewToggle } from '@/components/ViewToggle';
import { useCreationLibraryView } from '@/components/creation-sessions/libraryViewPreference';
import { useLocalDraftActions } from '@/components/workspace/useLocalDraftActions';
import { CanvasAppFilterBar } from './CanvasAppFilterBar';
import { CanvasCardList } from './CanvasCardList';
import { filterByStage, type CanvasAppFilter } from './canvasAppFilter';
import { useDeviceBoards } from './useDeviceBoardCards';
import styles from './CanvasLibraryHome.module.css';

/**
 * "On this device": every board this device holds (a guest's, a no-workspace account's, the
 * workspace's own), each opened on its board — from the device shell while offline — with a count
 * and an All / Making / Live filter over each board's arc stage. Nothing until there is one. The
 * canvas library (`app/create/CanvasLibraryClient`) shows it exactly where the workspace library
 * (`CreationLibraryPanel`, which has the same filter) cannot list boards: signed out, signed in
 * without a workspace, or offline. A board never saved to a workspace is marked so and carries its
 * rename / move / merge / delete actions at its base; Cards | List is the remembered library layout.
 */
export function CanvasDeviceBoards() {
  const t = useTranslations('canvasLibrary.home');
  const tLibrary = useTranslations('canvasLibrary');
  const { cards, pending, refresh, failed } = useDeviceBoards();
  const actionsFor = useLocalDraftActions(pending, refresh);
  const [view, setView] = useCreationLibraryView();
  const online = useBrowserOnline();
  const [filter, setFilter] = useState<CanvasAppFilter>('all');
  const visible = useMemo(() => filterByStage(cards, filter), [cards, filter]);
  if (failed) return <p role="alert" className={styles.error}>{tLibrary('boardsFailed')}</p>;
  if (cards.length === 0) return null;
  return (
    <>
      {!online && <p role="status" className={styles.notice}>{tLibrary('offlineNotice')}</p>}
      <CanvasCardList
        paginate
        id="canvas-device-boards-title"
        title={t('deviceBoards')}
        cards={visible}
        showCount
        emptyText={t('filterEmpty')}
        view={view}
        renderActions={(card) => actionsFor(card.key)}
        action={<><CanvasAppFilterBar value={filter} onChange={setFilter} /><ViewToggle value={view} onChange={setView} /></>}
      />
    </>
  );
}
