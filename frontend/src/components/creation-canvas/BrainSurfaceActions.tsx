/*
 * No `'use client'` — imported only from `BrainDock`, `CreationNode` and `CanvasChatSurface`, all inside the canvas's own
 * client boundary. See the `use-client-is-a-declaration` rule.
 */
import { useTranslations } from 'next-intl';
import { Icon } from '@/components/ui/Icon';
import styles from './styles/brain.module.css';
import { BrainSurfaceMenu } from './BrainSurfaceMenu';
import { CopyCanvasDiagnosticsButton } from './canvasDiagnosticsContext';
import { useBrainSurfaceView } from './brainSurfaceView';
import type { BrainDockMode, BrainDockSide, BrainDockSize } from './brainDockPreferences';

/*
 * The Brain surface's header controls, in a module of their own: three placements draw
 * them — the edge dock, the Brain Object on the graph and the chat surface — and none
 * of the other two should have to import the dock to get its header.
 */

export interface BrainSurfaceActionsProps {
  mode: BrainDockMode;
  showExecutionSteps: boolean;
  /** Move the conversation between the edge and the Brain Object. Omitted by a
   *  placement that has nowhere to move to (the Chat lens) — the row is then not offered. */
  onModeChange?: (mode: BrainDockMode) => void;
  onShowExecutionStepsChange: (show: boolean) => void;
  /** Put the conversation away. Omitted by a placement that IS the conversation, where
   *  there is nothing left on screen once it goes — the way out of that one is the
   *  surface switcher, not a dismiss. */
  onClose?: () => void;
  /** Edge-only placement controls; an inline surface is sized by its Object. */
  side?: BrainDockSide;
  size?: BrainDockSize;
  onSideChange?: (side: BrainDockSide) => void;
  onSizeChange?: (size: BrainDockSize) => void;
  /**
   * Put the prompt back on the board. Passed ONLY by the placement that currently holds
   * it, so the control lives beside the thing it releases and exists in exactly one
   * place: the way IN is the prompt's own header while it floats, the way OUT is here
   * once it no longer has a header of its own to carry it.
   */
  onUndockPrompt?: () => void;
  /** Open the session's history. Omitted by a placement with no history to open. */
  onHistory?: () => void;
}

/**
 * The header's controls, in ONE row: Context, Copy diagnostics, the "More" menu that
 * holds every display and placement setting by name (`BrainSurfaceMenu`), and Close.
 *
 * The Context toggle used to sit in a second row under the header with a "CHAT" caption;
 * it shares the body's view through `brainSurfaceView`, so it can live up here and that
 * row is gone.
 */
export function BrainSurfaceActions({ onClose, onHistory, ...menu }: BrainSurfaceActionsProps) {
  const t = useTranslations('creationCanvas');
  const { view, setView, hiddenConflictCount } = useBrainSurfaceView();
  // The Chat view is where the conflicts card is: while Context shows, the way back carries the count of what waits there.
  const toggleLabel = hiddenConflictCount > 0 ? t('contextBackToConflicts', { count: hiddenConflictCount }) : t('context');

  return (
    <div className={styles.brainDockActions}>
      <button
        type="button"
        aria-pressed={view === 'context'}
        aria-label={toggleLabel}
        title={toggleLabel}
        data-testid="brain-view-toggle"
        style={hiddenConflictCount > 0 ? { position: 'relative' } : undefined}
        onClick={() => setView(view === 'context' ? 'chat' : 'context')}
      >
        <Icon name="info" size={15} />
        {hiddenConflictCount > 0 && (
          <span
            data-testid="brain-chat-conflict-badge"
            aria-hidden
            className="ui-text-small"
            style={{
              position: 'absolute', top: -4, insetInlineEnd: -4, minWidth: 16, height: 16, padding: '0 var(--space-1)', borderRadius: 'var(--radius-md)',
              background: 'var(--warning)', color: 'var(--text-on-accent)', lineHeight: '16px', textAlign: 'center',
            }}
          >{hiddenConflictCount}</span>
        )}
      </button>
      {/* The canvas's diagnostics report — in every placement of this header, on every
          surface, including the ones that hide the board. */}
      <CopyCanvasDiagnosticsButton />
      <BrainSurfaceMenu {...menu} />
      {onHistory && <button type="button" aria-label={t('brainHistory')} title={t('brainHistory')} onClick={onHistory}><Icon name="clock" size={15} /></button>}
      {onClose && <button type="button" aria-label={t('closeBrain')} title={t('closeBrain')} onClick={onClose}><Icon name="close" size={15} /></button>}
    </div>
  );
}
