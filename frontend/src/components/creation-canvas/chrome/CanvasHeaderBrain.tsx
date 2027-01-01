// No 'use client' directive: rendered only inside the `CreationCanvas` client boundary.
import { useTranslations } from 'next-intl';
import { HeaderBrain, type WorldBrainNews } from '@builderforce/knowledge-graph-view';
import { useBoardConflicts } from '@/components/canvas/useBoardConflicts';
import { useAgentWorldCopy } from '@/lib/knowledge/useAgentWorldCopy';
import { useCanvasSurfaceSlice, useCanvasTurnSlice } from '../canvasBoardSlices';
import { useCanvasComposerRuntime } from '../canvasRuntimeContext';
import { useCanvasActionGroup } from '../canvasActionsContext';
import { useCanvasChatPlacement } from '../canvasChatContext';
import { useCanvasSessionFacts } from './canvasSessionContext';

/**
 * The board's ONE Brain control: it opens and closes the docked conversation, and while that is shut it is the only thing that says
 * a decision waits, a reply arrived or a turn runs. Presenting changes nothing here: the two are shown side by side. On a surface
 * that IS the conversation, putting the chat away shows the World.
 */
export function CanvasHeaderBrain() {
  const t = useTranslations('creationCanvas');
  const copy = useAgentWorldCopy();
  const { sessionId } = useCanvasSessionFacts();
  const { surfaceDef: { brainIsSurface }, setSurface } = useCanvasSurfaceSlice();
  const { thinking } = useCanvasTurnSlice();
  const { brainDockDrawn } = useCanvasChatPlacement();
  const { updateBrainDock } = useCanvasComposerRuntime();
  const { brainUnreadReplies: unread } = useCanvasActionGroup('brain');
  const shown = brainDockDrawn || brainIsSurface;
  // Read ONLY while the chat is shut: open, the card in the conversation is the one reader, so there is one store subscription either way.
  const decisions = useBoardConflicts(sessionId, !shown).conflicts.length;
  const news = (): WorldBrainNews | undefined => {
    if (shown) return undefined;
    // A waiting decision wins: it is the one thing nobody can see from a shut Brain.
    if (decisions > 0) return { tone: 'needs', count: decisions, label: t('brainLauncher.conflicts', { count: decisions }) };
    return unread > 0 ? { tone: 'unread', count: unread, label: t('brainLauncher.unread', { count: unread }) } : undefined;
  };
  return <HeaderBrain copy={copy} brain={{
    shown,
    toggle: () => { if (brainIsSurface) setSurface('room'); else updateBrainDock({ open: !brainDockDrawn }); },
    news: news(),
    working: !shown && thinking ? t('openBrainDockBusy') : undefined,
  }} />;
}
