// No 'use client' directive: these are only ever rendered by `CreationCanvas`, which is
// already a client component, so the boundary is inherited and a second declaration here
// would only add another file to the architecture ratchet's client-component tally — the
// same reason `CanvasSessionActions` omits it.
import { useTranslations } from 'next-intl';
import { IconBar } from '@builderforce/design-system/react';
import { canvasChromeShows } from '@/lib/canvasChrome';
import type { CanvasSurfaceId } from '@/lib/canvasSurfaces';
import type { CanvasSessionActionId } from '@/lib/canvasSessionActions';
import { CanvasSessionActions, type CanvasBarGroupSlots, type CanvasSessionActionHandler } from './CanvasSessionActions';
import styles from './styles/chrome.module.css';
import commandBarStyles from './styles/commandBar.module.css';

export interface CanvasCommandBarProps {
  surface: CanvasSurfaceId;
  collapsed: boolean;
  onToggleCollapse: () => void;
  handlers: Record<CanvasSessionActionId, CanvasSessionActionHandler>;
  /**
   * The ••• sheet's trigger and the sheet itself — the board's own errands, including
   * the view commands. Drawn in the `Board` group, the one group that names no stage.
   */
  boardMenu?: React.ReactNode;
  /** Host contributions that act on the board — an editor's capture actions, a vendor
   *  setup prompt. They join the `Board` group for the same reason `boardMenu` does. */
  extras?: React.ReactNode;
}

export function CanvasCommandBar({
  surface,
  collapsed,
  onToggleCollapse,
  handlers,
  boardMenu,
  extras,
}: CanvasCommandBarProps) {
  const t = useTranslations('creationCanvas');
  const showsActions = canvasChromeShows('actions', collapsed);
  const foldLabel = collapsed ? t('expandBar') : t('collapseBar');
  /**
   * What this bar puts into each named group. Every entry is gated by the ONE collapse
   * table — `canvasChromeShows` — rather than by a rule this component remembers, which
   * is what keeps "the roster stays and the buttons go" true in the bar, in the phone
   * sheet and in whatever a surface contributed.
   */
  const groupSlots: CanvasBarGroupSlots = {
    board: {
      lead: showsActions ? extras : undefined,
      /* The ••• sheet, then the fold. The toggle is NEVER hidden — a collapse with no way
         back is a one-way door — and it is last so the controls it removes vanish
         leftwards rather than jumping under the cursor that just pressed it. */
      trail: <>
        {showsActions && boardMenu}
        <IconBar
          mode="toggle"
          label={foldLabel}
          className={styles.commandBarCollapse}
          value={collapsed ? 'fold' : null}
          onPick={onToggleCollapse}
          items={[{ id: 'fold', label: foldLabel, icon: collapsed ? 'expand-bar' : 'collapse-bar', data: { 'data-testid': 'canvas-bar-collapse' } }]}
        />
      </>,
    },
  };

  return (
    <div
      className={commandBarStyles.headerCommands}
      data-collapsed={collapsed ? 'true' : 'false'}
      data-surface={surface}
      data-testid="canvas-command-bar"
      role="toolbar"
      aria-label={t('commandBar')}
    >
      <CanvasSessionActions
        variant="bar"
        surface={surface}
        collapsed={collapsed}
        handlers={handlers}
        groupSlots={groupSlots}
      />
    </div>
  );
}
