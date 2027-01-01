/*
 * No `'use client'`: a hook, imported only from inside the `CreationCanvas` client boundary.
 */
import { useMemo } from 'react';
import { useTranslations } from 'next-intl';
import type { ObjectReadings } from '@builderforce/knowledge-graph-view';
import type { CanvasSurfaceId } from '@/lib/canvasSurfaces';
import { WORKSPACE_VIEWS, isWorkspaceView } from '@/lib/workspaceViews';
import { useContributedSurfaceActions } from '../canvasSurfaceActions';
import { useActiveWorkspaceView, useSelectWorkspaceView } from '../hooks/useWorkspaceView';

/**
 * The open site's readings (Preview · Code · Data) as the World object panel's readings switch (`ObjectReadings`).
 *
 * The same views the workspace view bar offers, through the same two hooks, so the panel and
 * the bar can never disagree about which reading is lit. Only the readings this site can show
 * are listed (a browser-held site has no Data). None until the site has published its readings.
 */
export function useObjectPanelTabs(setSurface: (surface: CanvasSurfaceId) => void): ObjectReadings | undefined {
  const t = useTranslations('creationCanvas.workspaceViews');
  const { readings } = useContributedSurfaceActions();
  const active = useActiveWorkspaceView('app');
  const select = useSelectWorkspaceView(setSurface, 'app');
  return useMemo(() => {
    if (!readings) return undefined;
    const tabs = WORKSPACE_VIEWS
      .filter((def) => def.surface === 'app' && def.reading && readings.available.includes(def.reading))
      .map((def) => ({ id: def.id, label: t(`tabs.${def.id}` as 'tabs.board'), icon: def.icon }));
    return {
      tabs,
      ...(active ? { active } : {}),
      onChange: (id: string) => { if (isWorkspaceView(id)) select(id); },
    };
  }, [readings, t, active, select]);
}
