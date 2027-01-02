/*
 * No `'use client'`: a hook, imported only from inside the `CreationCanvas` client boundary.
 */
import { useTranslations } from 'next-intl';
import type { IconBarItem } from '@builderforce/design-system/react';
import { useLayoutState } from '@/lib/canvas/useWorldLayout';
import { useCanvasActionGroup, type CanvasActions } from '../canvasActionsContext';
import { useCanvasDrawingSlice } from '../canvasBoardSlices';
import { useCanvasSessionFacts } from '../chrome/canvasSessionContext';
import { useBuildSwitch } from './useBuildSwitch';

/**
 * Build in the World's bar. Only one tool is in hand: starting Build puts down Connect, the selecting box and an object that waits for
 * its spot, and taking one of those up (or anything that puts the bar or the ground away) ends Build. Null where there is no ground to
 * build on.
 */
export function useBuildButton(drawn: boolean, ground: boolean): IconBarItem | null {
  const tw = useTranslations('agentWorldShell');
  const { canEdit } = useCanvasSessionFacts();
  const { canEdit: canLayout } = useLayoutState();
  const { connecting, setConnecting, canvasGesture, setCanvasGesture } = useCanvasDrawingSlice();
  // Undefined where the board publishes no actions.
  const intake = useCanvasActionGroup('intake') as CanvasActions['intake'] | undefined;
  const build = useBuildSwitch({
    locked: canEdit || canLayout ? null : tw('absentViewOnly'),
    over: !drawn || !ground || Boolean(connecting || intake?.placing) || canvasGesture === 'select',
    first: () => {
      setConnecting(null);
      intake?.cancelPlacing?.();
      setCanvasGesture('pan');
    },
  });
  return ground ? { id: 'build', icon: 'move', ...build, data: { 'data-testid': 'world-build' } } : null;
}
