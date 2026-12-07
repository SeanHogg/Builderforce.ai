// No 'use client' directive: rendered only inside the `CreationCanvas` client boundary.
import { useTranslations } from 'next-intl';
import { ProveIdeaIcon } from '@/components/canvas/CanvasCommands';
import type { CanvasSessionActionHandler } from '../CanvasSessionActions';
import type { ReactNode } from 'react';
import { surfacesForPhase, type CanvasPhase } from '@/lib/canvasPhases';
import { viewForSurface } from '@/lib/workspaceViews';
import { CanvasSurfaceSwitcher } from '../CanvasSurfaceSwitcher';
import { WorkspaceViewBar, type WorkspaceViewBarProps } from './WorkspaceViewBar';
import styles from '../styles/studioHeader.module.css';

export interface StageToolbarProps extends WorkspaceViewBarProps {
  phase: CanvasPhase;
  promptControl?: ReactNode;
  prove?: CanvasSessionActionHandler;
}

/**
 * The row over the stage: the views with the open view's tools, and the phase's surfaces.
 * It wraps onto more rows when the stage is narrow, so icons never overlap.
 */
export function StageToolbar({ phase, promptControl, prove, ...view }: StageToolbarProps) {
  const t = useTranslations('creationCanvas');
  return (
    <div className={styles.toolbar} data-testid="stage-toolbar">
      <WorkspaceViewBar {...view} />
      <div className={styles.surfaces}>
        <CanvasSurfaceSwitcher surface={view.surface} onChange={view.setSurface} variant="header" allowedIds={surfacesForPhase(phase).filter((id) => viewForSurface(id) === null)} />
      </div>
      {view.surface === 'ideas' && prove && prove.available !== false && (
        <button type="button" className={styles.pill} disabled={prove.disabled} onClick={prove.run}>
          <ProveIdeaIcon />{t('proveIt')}
        </button>
      )}
      {promptControl}
    </div>
  );
}
