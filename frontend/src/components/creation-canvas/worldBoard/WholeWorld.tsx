/*
 * No `'use client'`: loaded only by the World page's client island.
 */
import type { ReactNode } from 'react';
import { markWorldBrainPlace } from '@/lib/brain/worldBrainPlace';
import { WorldSessionsProvider } from '@/lib/canvas/WorldSessionsContext';
import { CanvasWorldSurface } from '../CanvasWorldSurface';
import { WorldHeaderToolsProvider } from '../chrome/worldHeaderTools';
import { LibraryInWorldProvider } from './LibraryInWorldProvider';
import { WholeWorldHeader } from './WholeWorldHeader';
import { WorldAreasProvider } from './worldAreas';
import styles from './wholeWorld.module.css';

const NO_BOARDS: readonly string[] = [];

/** The same World a board is drawn in, with no session entered: all the areas, and the page's `library` as All sessions. */
export function WholeWorld({ projectId, library }: { projectId: number | null; library: ReactNode }) {
  return <WorldHeaderToolsProvider><WorldAreasProvider><WorldSessionsProvider here={NO_BOARDS} showing="world">
    <WholeWorldHeader />
    <div className={styles.world} data-whole-world="">
      <CanvasWorldSurface projectId={projectId} library={<LibraryInWorldProvider>{library}</LibraryInWorldProvider>} />
      <div ref={markWorldBrainPlace} className={styles.place} data-testid="whole-world-brain" />
    </div>
  </WorldSessionsProvider></WorldAreasProvider></WorldHeaderToolsProvider>;
}
