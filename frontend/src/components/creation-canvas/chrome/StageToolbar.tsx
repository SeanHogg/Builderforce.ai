// No 'use client' directive: rendered only inside the `CreationCanvas` client boundary.
import { SurfaceTools, type SurfaceToolsProps } from './SurfaceTools';
import styles from '../styles/studioHeader.module.css';

export type StageToolbarProps = SurfaceToolsProps;

/**
 * The row over a surface drawn on its own: the way back to the World with that surface's tools.
 * It wraps onto more rows when the stage is narrow, so icons never overlap.
 */
export function StageToolbar(tools: StageToolbarProps) {
  return (
    <div className={styles.toolbar} data-testid="stage-toolbar">
      <SurfaceTools {...tools} />
    </div>
  );
}
