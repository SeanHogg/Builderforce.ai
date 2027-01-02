// No 'use client' directive: rendered only inside the `CreationCanvas` client boundary.
import { useCallback, type RefObject } from 'react';
import { useCanvasSessionFacts } from '../chrome/canvasSessionContext';
import { BuildRow } from './BuildRow';

/** Build's row for the World's bar (`useBuildButton`): in the stage of the World the bar stands in. */
export function WorldBuildRow({ barRef }: { barRef: RefObject<HTMLElement | null> }) {
  const session = useCanvasSessionFacts();
  const stageOf = useCallback(() => barRef.current?.closest('[data-canvas-shell], .aw-shell')?.querySelector('.aw-stage') ?? null, [barRef]);
  const backTo = useCallback(() => barRef.current?.querySelector<HTMLElement>("[data-iconbar-item='build']") ?? null, [barRef]);
  return <BuildRow session={session} stageOf={stageOf} backTo={backTo} />;
}
