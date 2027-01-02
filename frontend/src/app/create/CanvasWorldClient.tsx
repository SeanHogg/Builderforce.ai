'use client';

import dynamic from 'next/dynamic';
import { loadCanvasStage } from '@/components/canvas/LazyCanvasStage';
import { startEarly } from '@/components/creation-canvas/startEarly';
import { useSessionWorldReady } from '@/components/creation-canvas/useSessionWorldReady';
import type { WholeWorld as WorldComponent } from '@/components/creation-canvas/worldBoard/WholeWorld';
import { requiredSurface } from '@/components/recoverableSurface';
import { useOptionalProjectScope } from '@/lib/ProjectScopeContext';
import CanvasLibraryClient from './CanvasLibraryClient';
import styles from './CanvasWorld.module.css';

/** The loader below. Not set where the compiler takes it out: on the server. */
let worldLoader: (() => Promise<typeof WorldComponent>) | undefined;

/** The World and its sessions carry three.js, so the page's own chunk does not. Its `import()` stays inside `dynamic()` (`scripts/lib/serverGraph.mjs`). */
const WholeWorld = requiredSurface(() => dynamic(
  worldLoader = () => import('@/components/creation-canvas/worldBoard/WholeWorld').then((module) => module.WholeWorld),
  { ssr: false },
));

/** Only a page that shows the whole World runs this module. */
const worldHere = startEarly('CanvasWorldClient', worldLoader);

/**
 * `/create`: the one World at its widest, every session a coloured area on the ground, with the canvas library as "All sessions" in
 * the World's own panel. `/create/<id>` is the same World with that session entered.
 */
export default function CanvasWorldClient() {
  const projectId = useOptionalProjectScope()?.currentProjectId ?? null;
  useSessionWorldReady(worldHere, loadCanvasStage);
  return (
    <div className={`app-full-height ${styles.world}`}>
      <WholeWorld projectId={projectId} library={<div className={styles.library}><CanvasLibraryClient /></div>} />
    </div>
  );
}
