// No 'use client' directive: rendered only by the app shell, inside its client boundary.
import type { ComponentType } from 'react';
import dynamic from 'next/dynamic';
import { useTranslations } from 'next-intl';
import { requiredSurface } from '@/components/recoverableSurface';
import { useShownRoute } from '@/lib/canvas/worldAddress';
import { isWorldRoute } from '@/lib/workbenchPolicy';

function CanvasLoading() {
  const t = useTranslations('creationCanvas');
  // Over the whole World the board waits hidden: it neither says it is loading nor takes half the World's width.
  if (isWorldRoute(useShownRoute())) return null;
  // `relative`: its word stands over a World that is held.
  return <div role="status" style={{ position: 'relative', flex: 1, display: 'grid', placeItems: 'center' }}>{t('loading')}</div>;
}

/** The loader below. Not set where the compiler takes it out: on the server. */
let stageLoader: (() => Promise<ComponentType>) | undefined;

/** The board itself: a chunk that cannot be loaded says so on the stage and leaves the shell around it alone. */
export const CanvasStage = requiredSurface(() => dynamic(
  stageLoader = () => import('./CanvasStage').then((module) => module.CanvasStage),
  { ssr: false, loading: CanvasLoading },
));

/** Loads the board ahead, with the loader above, where the page does not need it yet (`useSessionWorldReady`). */
export const loadCanvasStage = async (): Promise<unknown> => stageLoader?.();
