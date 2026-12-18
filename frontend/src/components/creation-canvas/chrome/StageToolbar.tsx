// No 'use client' directive: rendered only inside the `CreationCanvas` client boundary.
import type { ReactNode } from 'react';
import { SurfaceTools, type SurfaceToolsProps } from './SurfaceTools';
import styles from '../styles/studioHeader.module.css';

export interface StageToolbarProps extends SurfaceToolsProps {
  promptControl?: ReactNode;
}

/**
 * The row over a surface drawn on its own: the way back to the World with that surface's tools, and the prompt's placement.
 * It wraps onto more rows when the stage is narrow, so icons never overlap.
 */
export function StageToolbar({ promptControl, ...tools }: StageToolbarProps) {
  return (
    <div className={styles.toolbar} data-testid="stage-toolbar">
      <SurfaceTools {...tools} />
      {promptControl}
    </div>
  );
}
