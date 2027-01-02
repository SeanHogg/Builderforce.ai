/*
 * No `'use client'`: loaded only by the World page's client island and a host's own World.
 */
import { useEffect } from 'react';
import { useTranslations } from 'next-intl';
import type { IconBarItem } from '@builderforce/design-system/react';
import { useOptionalAuth } from '@/lib/AuthContext';
import { useLayoutState } from '@/lib/canvas/useWorldLayout';
import { isTypingTarget } from '@/lib/keyboardTarget';
import { redoBuild, undoBuild, useBuildHistory } from './buildHistory';
import { useBuildSwitch, type BuildSwitch } from './useBuildSwitch';
import { sayInBuild, useBuildState } from './worldBuildStore';

/** A step that could not be taken says why itself. */
const step = (act: () => Promise<boolean>) => () => { void act().then((done) => { if (done) sayInBuild(null); }); };
const undo = step(undoBuild), redo = step(redoBuild);

/** The keys the board has for its steps, which are Build's alone where no board is. */
function useUndoKeys(on: boolean): void {
  useEffect(() => {
    if (!on) return undefined;
    const press = (event: KeyboardEvent) => {
      const key = event.key.toLowerCase();
      if (!(event.ctrlKey || event.metaKey) || (key !== 'z' && key !== 'y') || isTypingTarget(event.target)) return;
      event.preventDefault();
      if (key === 'y' || event.shiftKey) redo(); else undo();
    };
    window.addEventListener('keydown', press);
    return () => window.removeEventListener('keydown', press);
  }, [on]);
}

/**
 * BUILD WITH NO SESSION ENTERED: the towns, the HQ, the kiosks, the sessions and the landscape are the workspace's, so nobody has to
 * open a session to move them. The bar's button, and its steps back and forward. `toHost`: whether somebody is signed in to a host
 * that draws the World itself, in place of the page's own sign-in.
 */
export function useWholeWorldBuild(toHost?: boolean): { build: BuildSwitch; steps: IconBarItem[] } {
  const t = useTranslations('creationCanvas.worldBuild');
  const tw = useTranslations('agentWorldShell');
  const toPage = useOptionalAuth()?.isAuthenticated ?? false, signedIn = toHost ?? toPage;
  const { canEdit } = useLayoutState();
  const { on } = useBuildState();
  const { canUndo, canRedo } = useBuildHistory();
  const build = useBuildSwitch({ locked: !signedIn ? tw('absentSignedOut') : canEdit ? null : t('landscapeLocked') });
  useUndoKeys(on);
  return { build, steps: [
    { id: 'undo', label: t('undo'), icon: 'undo', disabled: !canUndo, run: undo },
    { id: 'redo', label: t('redo'), icon: 'redo', disabled: !canRedo, run: redo },
  ] };
}
