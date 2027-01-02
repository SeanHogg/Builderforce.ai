/*
 * No `'use client'`: a hook, imported only from inside the canvas's and the World page's client boundaries.
 */
import { useEffect } from 'react';
import { useTranslations } from 'next-intl';
import { useBoardOnScreen } from '@/lib/canvas/BoardOnScreenContext';
import { leaveBuild, startBuild, useBuildState } from './worldBuildStore';

export interface BuildSwitch { label: string; title: string; pressed: boolean; disabled: boolean; run(): void }

/**
 * THE Build button, wherever it stands: in Build and out of it. `locked`: why this person cannot build here. `over`: something else has
 * the ground now, which ends Build. `first` puts down what else is in hand.
 */
export function useBuildSwitch({ locked, over = false, first }: { locked: string | null; over?: boolean; first?: () => void }): BuildSwitch {
  const t = useTranslations('creationCanvas.worldBuild');
  const { on } = useBuildState();
  const ends = over || locked !== null;
  // Build is the page's: a board that is kept behind another one has no say in it.
  const onScreen = useBoardOnScreen();
  useEffect(() => { if (on && ends && onScreen) leaveBuild(); }, [ends, on, onScreen]);
  return {
    label: t('build'), title: locked ?? t('buildHint'), pressed: on, disabled: locked !== null,
    run: () => {
      if (locked !== null) return;
      if (on) { leaveBuild(); return; }
      first?.();
      startBuild();
    },
  };
}
