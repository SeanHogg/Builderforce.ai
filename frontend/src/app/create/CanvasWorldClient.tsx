'use client';

import dynamic from 'next/dynamic';
import { useSessionWorldReady } from '@/components/creation-canvas/useSessionWorldReady';
import { requiredSurface } from '@/components/recoverableSurface';
import { useOptionalProjectScope } from '@/lib/ProjectScopeContext';
import CanvasLibraryClient from './CanvasLibraryClient';
import styles from './CanvasWorld.module.css';

/** The World and its sessions carry three.js, so the page's own chunk does not. */
const WholeWorld = requiredSurface(() => dynamic(
  () => import('@/components/creation-canvas/worldBoard/WholeWorld').then((module) => module.WholeWorld),
  { ssr: false },
));

/**
 * `/create`: the one World at its widest, every session a coloured area on the ground, with the canvas library as "All sessions" in
 * the World's own panel. `/create/<id>` is the same World with that session entered.
 */
export default function CanvasWorldClient() {
  const projectId = useOptionalProjectScope()?.currentProjectId ?? null;
  useSessionWorldReady();
  return (
    <div className={`app-full-height ${styles.world}`}>
      <WholeWorld projectId={projectId} library={<div className={styles.library}><CanvasLibraryClient /></div>} />
    </div>
  );
}
