/*
 * No `'use client'`: a hook, imported only from inside the `CreationCanvas` client boundary.
 */
import { useMemo } from 'react';
import { useTranslations } from 'next-intl';
import type { SlideOutPanelTab } from '@/components/SlideOutPanel';
import type { CanvasSurfaceId } from '@/lib/canvasSurfaces';
import { WORKSPACE_VIEWS, isWorkspaceView } from '@/lib/workspaceViews';
import { useContributedSurfaceActions } from '../canvasSurfaceActions';
import { useActiveWorkspaceView, useSelectWorkspaceView } from '../hooks/useWorkspaceView';

/**
 * The open site's readings (Preview · Code · Data) as the panel's own tabs.
 *
 * The same views the workspace view bar offers, through the same two hooks, so the panel and
 * the bar can never disagree about which reading is lit. Only the readings this site can show
 * are listed (a browser-held site has no Data). No tabs until the site has published its readings.
 */
export function useObjectPanelTabs(setSurface: (surface: CanvasSurfaceId) => void): {
  tabs: SlideOutPanelTab[] | undefined;
  activeTabId: string | undefined;
  onTabChange: (id: string) => void;
} {
  const t = useTranslations('creationCanvas.workspaceViews');
  const { readings } = useContributedSurfaceActions();
  const active = useActiveWorkspaceView('app');
  const select = useSelectWorkspaceView(setSurface, 'app');
  const tabs = useMemo(() => {
    if (!readings) return undefined;
    return WORKSPACE_VIEWS
      .filter((def) => def.surface === 'app' && def.reading && readings.available.includes(def.reading))
      .map((def) => ({ id: def.id, label: t(`tabs.${def.id}` as 'tabs.board') }));
  }, [readings, t]);
  return {
    tabs,
    activeTabId: active ?? undefined,
    onTabChange: (id) => { if (isWorkspaceView(id)) select(id); },
  };
}
