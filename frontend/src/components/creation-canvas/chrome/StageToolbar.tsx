// No 'use client' directive: rendered only inside the `CreationCanvas` client boundary.
import type { ReactNode } from 'react';
import { canvasChromeShows } from '@/lib/canvasChrome';
import { surfacesForPhase, type CanvasPhase } from '@/lib/canvasPhases';
import { viewForSurface } from '@/lib/workspaceViews';
import { CanvasSurfaceSwitcher } from '../CanvasSurfaceSwitcher';
import { WorkspaceViewBar, type WorkspaceViewBarProps } from './WorkspaceViewBar';
import styles from '../styles/studioHeader.module.css';

export interface StageToolbarProps extends WorkspaceViewBarProps {
  phase: CanvasPhase;
  promptControl?: ReactNode;
}

/**
 * The row over the stage: the views with the open view's tools, and the phase's surfaces.
 * It wraps onto more rows when the stage is narrow, so icons never overlap.
 */
export function StageToolbar({ phase, promptControl, ...view }: StageToolbarProps) {
  return (
    <div className={styles.toolbar} data-testid="stage-toolbar">
      <WorkspaceViewBar {...view} />
      {canvasChromeShows('surfaces', view.collapsed) && <div className={styles.surfaces}>
        <CanvasSurfaceSwitcher surface={view.surface} onChange={view.setSurface} variant="header" allowedIds={surfacesForPhase(phase).filter((id) => viewForSurface(id) === null)} />
      </div>}
      {promptControl}
    </div>
  );
}
