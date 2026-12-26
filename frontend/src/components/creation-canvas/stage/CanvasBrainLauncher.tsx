import { memo } from 'react';
import { useTranslations } from 'next-intl';
import styles from '../styles/brain.module.css';
import { SurfaceLauncher } from '@seanhogg/builderforce-brain-ui';
import { useBoardConflicts } from '@/components/canvas/useBoardConflicts';
import { useCanvasLiveSlice, useCanvasSurfaceSlice, useCanvasTurnSlice } from '../canvasBoardSlices';
import { useCanvasComposerRuntime } from '../canvasRuntimeContext';
import { useCanvasActionGroup } from '../canvasActionsContext';
import { useCanvasChatPlacement } from '../canvasChatContext';
import { useCanvasSessionFacts } from '../chrome/canvasSessionContext';
import { useSessionDockSlice } from '../chrome/canvasSessionSlices';
import { brainChatShown } from '../hooks/brainChatShown';

/**
 * The way back to a closed Brain, and the only thing that says a reply arrived
 * while it was shut. An inline Brain with its Object still on the board offers
 * its own way back, so this appears only when there is none.
 *
 * THE COUNT IS WHAT MAKES "BRAIN NEVER COVERS THE SURFACE" HONEST: on a phone
 * the dock is a sheet the reader opens, and without a count "open it when you
 * want it" means "open it every thirty seconds in case". It WINS the label when
 * there is one — "Show Brain chat" beside a badge names itself twice.
 */
export const CanvasBrainLauncher = memo(function CanvasBrainLauncher() {
  const t = useTranslations('creationCanvas');
  const { sessionId: boardId } = useCanvasSessionFacts();
  const { presentMode: presenting } = useCanvasLiveSlice();
  const { surfaceDef } = useCanvasSurfaceSlice();
  const { thinking } = useCanvasTurnSlice();
  const { brainDock } = useSessionDockSlice();
  const { updateBrainDock } = useCanvasComposerRuntime();
  const { brainPlacement, brainNode, brainUnreadReplies: unreadReplies } = useCanvasActionGroup('brain');
  // The placement in effect, not the stored preference: a prompt set to dock floats while the Brain panel is shut.
  const { brainDockDrawn, effectivePromptPlacement } = useCanvasChatPlacement();
  const side = brainDock.side;
  /**
   * Brain is closed and has no other way back. PRESENTING DOES NOT HIDE IT: a presentation is shown beside the
   * conversation (`brainChatShown`), so the way back to a shut Brain is offered while presenting too.
   */
  const visible = !brainChatShown({ dockOpen: brainDock.open, presenting }) && !surfaceDef.brainIsSurface && (brainPlacement === 'docked' || !brainNode);
  /**
   * No Brain surface is drawn to show the conflicts card (the dock is shut or only inline): the only state in which a
   * waiting decision cannot be seen, so the launcher announces it. Where a surface IS drawn (the docked panel, a lens whose
   * surface is the Brain) that surface's own provider is the one reader and its Chat-view toggle carries the count.
   */
  const closedHere = !brainDockDrawn && !surfaceDef.brainIsSurface;
  // The open conflicts of this board are read ONLY while the dock is shut: with it open the card in the
  // conversation is the one reader, so there is one store subscription either way.
  const { conflicts } = useBoardConflicts(boardId, closedHere);
  const decisions = conflicts.length;
  if (!visible && decisions === 0) return null;
  // A decision waiting WINS the label: it is the one thing that cannot be seen from a shut Brain.
  const unread = decisions > 0 ? t('brainLauncher.conflicts', { count: decisions }) : t('brainLauncher.unread', { count: unreadReplies });
  const label = decisions > 0 || unreadReplies > 0
    ? unread
    : thinking ? t('openBrainDockBusy') : t('openBrainDock');
  return (
    <SurfaceLauncher
      className={styles.brainDockLauncher}
      // `data-prompt`: on a phone the pill sits in the floating prompt's header row (`brain.module.css`).
      dataAttrs={{ 'data-testid': 'canvas-brain-launcher', 'data-side': side, 'data-prompt': effectivePromptPlacement === 'float' ? 'float' : 'none', 'data-state': decisions > 0 ? 'conflicts' : thinking ? 'running' : unreadReplies > 0 ? 'unread' : 'idle' }}
      // The conflicts card lives in the DOCKED conversation, so that is where this opens.
      // Opening the Brain never ends a presentation: the two are shown side by side.
      onOpen={() => updateBrainDock({ open: true, ...(decisions > 0 ? { mode: 'docked' as const } : {}) })}
      running={thinking}
      label={label}
      markSize={14}
      text={<span className={styles.brainDockLauncherText}>{decisions > 0 || unreadReplies > 0 ? unread : t('brain')}</span>}
    />
  );
});
