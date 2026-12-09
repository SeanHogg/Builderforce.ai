// No 'use client' directive: imported only from inside the `CreationCanvas` client boundary,
// like every other piece of canvas chrome.

import type { KeyboardEvent, ReactNode } from 'react';
import { useTranslations } from 'next-intl';
import { Icon } from '@/components/ui/Icon';
import { canvasChromeShows } from '@/lib/canvasChrome';
import type { CanvasSurfaceId } from '@/lib/canvasSurfaces';
import { WORKSPACE_VIEWS, type WorkspaceViewId } from '@/lib/workspaceViews';
import { useContributedSurfaceActions } from '../canvasSurfaceActions';
import { useActiveWorkspaceView, useSelectWorkspaceView } from '../hooks/useWorkspaceView';
import styles from '../styles/workspaceViewBar.module.css';

export interface WorkspaceViewBarProps {
  surface: CanvasSurfaceId;
  setSurface: (surface: CanvasSurfaceId) => void;
  /** The chrome is folded away: the view's status survives, its controls do not (`canvasChromeShows`). */
  collapsed: boolean;
  includeRunControl?: boolean;
  surfaceNavigation?: ReactNode;
}

/**
 * THE ONE VIEW BAR — Board · Preview · Code · Data · Runs · Insights, over the stage, for both
 * lenses (`lib/canvasLens.ts`: the two routes differ only in which view they open on).
 *
 * It replaced two switchers: the Studio bar (`CanvasLensBar`) and the Preview · Code · Data
 * segment the App surface drew inside its own toolbar. The tabs are DATA (`lib/workspaceViews.ts`,
 * each a surface plus, for an app, the reading to land on); the lit tab is read back from where
 * the board actually is, so the bar can never disagree with the stage. Surfaces that are not views
 * (ideas, knowledge, room, …) stay in the surface switcher, and while one is open no tab is lit.
 *
 * Beside the tabs it shows the open view's TOOLS — the controls and status the surface already
 * contributes through `useCanvasSurfaceActions` (the app's Run, Files, Terminal, Download; the
 * insights window). Preview's own toolbar (reload, device, open in a tab) is the preview pane's,
 * drawn in the stage under this bar, not repeated here.
 *
 * A tab whose reading this app cannot show (a browser-held app has no Data) is disabled rather
 * than hidden, so the six tabs are always the same six.
 */
export function WorkspaceViewBar({ surface, setSurface, collapsed, includeRunControl = false, surfaceNavigation }: WorkspaceViewBarProps) {
  const t = useTranslations('creationCanvas.workspaceViews');
  const active = useActiveWorkspaceView(surface);
  const select = useSelectWorkspaceView(setSurface);
  const { controls, status, readings, runControl } = useContributedSurfaceActions();

  const unavailable = (id: WorkspaceViewId): boolean => {
    const reading = WORKSPACE_VIEWS.find((def) => def.id === id)?.reading;
    return !!reading && !!readings && !readings.available.includes(reading);
  };

  // Arrow keys move between tabs and open them (automatic activation), skipping disabled ones.
  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const step = event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0;
    if (!step) return;
    const enabled = WORKSPACE_VIEWS.filter((def) => !unavailable(def.id));
    const index = enabled.findIndex((def) => def.id === active);
    const next = enabled[(Math.max(index, 0) + step + enabled.length) % enabled.length];
    if (!next) return;
    event.preventDefault();
    select(next.id);
    const tabs = event.currentTarget.querySelectorAll<HTMLElement>('[role="tab"]:not(:disabled)');
    tabs[enabled.indexOf(next)]?.focus();
  };

  return (
    <div className={styles.viewBar} data-testid="workspace-view-bar">
      <div className={styles.navigation}>
        <div role="tablist" aria-label={t('barLabel')} className={styles.tabs} onKeyDown={onKeyDown}>
          {WORKSPACE_VIEWS.map((def) => {
            const name = t(`tabs.${def.id}` as 'tabs.board');
            return (
              <button
                key={def.id}
                type="button"
                role="tab"
                className={styles.tab}
                aria-selected={active === def.id}
                tabIndex={active === def.id || (active === null && def.id === 'board') ? 0 : -1}
                disabled={unavailable(def.id)}
                title={name}
                onClick={() => select(def.id)}
              >
                <Icon name={def.icon} size={15} />
                <span className={styles.tabLabel}>{name}</span>
              </button>
            );
          })}
        </div>
        {surfaceNavigation}
      </div>
      {(controls || status || (includeRunControl && runControl)) && (
        <div className={styles.tools} aria-label={t('toolsLabel')} role="group">
          {canvasChromeShows('surfaceStatus', collapsed) && status}
          {includeRunControl && canvasChromeShows('surfaceControls', collapsed) && runControl}
          {canvasChromeShows('surfaceControls', collapsed) && controls}
        </div>
      )}
    </div>
  );
}
