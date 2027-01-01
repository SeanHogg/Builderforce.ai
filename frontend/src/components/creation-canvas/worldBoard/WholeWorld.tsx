/*
 * No `'use client'`: loaded only by the World page's client island.
 */
import type { ReactNode } from 'react';
import { WorldSessionsProvider } from '@/lib/canvas/WorldSessionsContext';
import { CanvasWorldSurface } from '../CanvasWorldSurface';

const NO_BOARDS: readonly string[] = [];

/** The same World a board is drawn in, with no session entered: all the areas, and the page's `library` as All sessions. */
export function WholeWorld({ projectId, library }: { projectId: number | null; library: ReactNode }) {
  return <WorldSessionsProvider here={NO_BOARDS}><CanvasWorldSurface projectId={projectId} library={library} /></WorldSessionsProvider>;
}
