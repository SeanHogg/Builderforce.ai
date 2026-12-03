// No `'use client'`: imported only by client components, so it is already on the client side of the boundary.

import { useMemo, useState } from 'react';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { useBrowserOnline } from '@/hooks/useBrowserOnline';
import { StudioAppFilterBar } from './StudioAppFilterBar';
import { StudioCardList } from './StudioCardList';
import { filterByStage, type StudioAppFilter } from './studioAppFilter';
import { useStudioApps } from './useStudioApps';
import styles from './StudioHome.module.css';

/**
 * "Your apps": the apps started here (any board with an app), each reopened in Studio, with a
 * count and an All / Making / Live filter over each app's arc stage. Nothing until there is one.
 */
export function StudioApps() {
  const t = useTranslations('studio.home');
  const tLibrary = useTranslations('studio.library');
  const cards = useStudioApps();
  const online = useBrowserOnline();
  const [filter, setFilter] = useState<StudioAppFilter>('all');
  const visible = useMemo(() => filterByStage(cards, filter), [cards, filter]);
  if (cards.length === 0) return null;
  return (
    <>
      {!online && <p role="status" className={styles.notice}>{tLibrary('offlineNotice')}</p>}
      <StudioCardList
        id="studio-apps-title"
        title={t('yourApps')}
        cards={visible}
        showCount
        emptyText={t('filterEmpty')}
        action={<>
          <StudioAppFilterBar value={filter} onChange={setFilter} />
          <Link href="/create?filter=build" className={styles.link}>{t('allOnCanvas')}</Link>
        </>}
      />
    </>
  );
}
