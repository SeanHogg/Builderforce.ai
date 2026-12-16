// No `'use client'`: imported only by client components, so it is already on the client side of the boundary.

import { useEffect, useState } from 'react';
import { useTranslations } from 'next-intl';
import { fetchProjects } from '@/lib/api';
import { useViewerSession } from '@/lib/viewerSession';
import { canvasAppPath } from '@/lib/canvas/canvasHost';
import { reportBackgroundFailure } from '@/lib/reportError';
import { CanvasCardList, type CanvasCard } from './CanvasCardList';

/**
 * The visitor's DURABLE IDE projects made from the old Studio composer — each opens on its board
 * through the project resolver (`canvasAppPath`). The composer no longer makes these (it starts a
 * canvas session), so this is the way back to projects made before, and renders nothing for someone
 * who has none: an empty "your projects will appear here" would promise a list nothing now fills.
 * The list read is the shared, client-cached `fetchProjects`.
 *
 * A failed read is REPORTED (the same background-failure path the board resolver uses) and shown
 * as a localized line under the title, so a list that never loads cannot pass for "no projects".
 */
export function CanvasRecentProjects() {
  const t = useTranslations('canvasLibrary.home');
  // The canvas tree has no AuthProvider in every host: the viewer session answers either way.
  const { hasTenant } = useViewerSession();
  const [cards, setCards] = useState<CanvasCard[]>([]);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (!hasTenant) return undefined;
    let cancelled = false;
    fetchProjects()
      .then((all) => {
        if (cancelled) return;
        setFailed(false);
        setCards(all
          // `origin: 'studio'` is the stored value for projects the old composer made.
          .filter((project) => project.origin === 'studio')
          .map((project) => ({ key: String(project.id), href: canvasAppPath(project.id), title: project.name, updatedAt: project.updated_at ?? project.updatedAt ?? null })));
      })
      .catch((error: unknown) => {
        void reportBackgroundFailure({
          title: 'CanvasRecentProjectsLoadFailed',
          message: error instanceof Error ? error.message : String(error),
          level: 'warning',
        });
        if (cancelled) return;
        setCards([]);
        setFailed(true);
      });
    return () => { cancelled = true; };
  }, [hasTenant]);

  return (
    <CanvasCardList
      id="canvas-recent-projects-title"
      title={t('recentTitle')}
      cards={hasTenant ? cards : []}
      emptyText={hasTenant && failed ? t('recentFailed') : undefined}
    />
  );
}
