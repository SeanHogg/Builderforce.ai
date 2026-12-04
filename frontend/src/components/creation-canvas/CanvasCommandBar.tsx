// No 'use client' directive: these are only ever rendered by `CreationCanvas`, which is
// already a client component, so the boundary is inherited and a second declaration here
// would only add another file to the architecture ratchet's client-component tally — the
// same reason `CanvasSessionActions` omits it.
import { useTranslations } from 'next-intl';
import { CollapseBarIcon, ExpandBarIcon } from '@/components/canvas/CanvasCommands';
import { canvasChromeShows } from '@/lib/canvasChrome';
import type { CanvasSurfaceId } from '@/lib/canvasSurfaces';
import type { CanvasSessionActionId } from '@/lib/canvasSessionActions';
import { mergeRefs } from '@/lib/mergeRefs';
import { CanvasSessionActions, type CanvasBarGroupSlots, type CanvasSessionActionHandler } from './CanvasSessionActions';
import { PanelDragHandle } from './PanelDragHandle';
import { usePanelDragOffset } from './usePanelDragOffset';
import styles from './styles/chrome.module.css';
import commandBarStyles from './styles/commandBar.module.css';

/**
 * THE bar. One floating card at the bottom of the canvas, holding everything you can do
 * to what you are looking at.
 *
 * ── WHY ONE BAR, AT THE BOTTOM ───────────────────────────────────────────────────
 * Because the canvas is the product and chrome across the top of it is rent. This board
 * used to spend a 54px session band plus a floating rail plus a phone action column on
 * controls, so a 900px-tall window gave the artefact about two thirds of itself and split
 * "what can I do" across three places that could each be scrolled, collapsed or hidden
 * independently. The scenario editors that people find easy to use all converged on the
 * same shape — the artefact takes the window, one bar floats over it — and they converged
 * on the bottom because that is where a hand rests and where a card can grow without
 * pushing the artefact down.
 *
 * ── THE BAR IS THE ARC ───────────────────────────────────────────────────────────
 * Its groups are `Idea · Make · Run · Measure · Reach`, in that order, in the same hues
 * the left rail's stage dots use, plus one `Board` group for what acts on the board
 * rather than on the work. Order is owned by `CANVAS_BAR_GROUP_ORDER` and not by a column
 * of JSX here: `CanvasSessionActions` draws each stage's registry actions, and this
 * component contributes only the `Board` group's own nodes.
 *
 * ── WHAT IS NOT ON THE BAR AT ALL ────────────────────────────────────────────────
 * People, Run and *Make it real* are in the header (`StudioHeaderActions`), Add and Fit
 * are the board view's tools in the stage toolbar (`BoardViewControls`), and the prompt's
 * placement is beside them (`PromptPlacementControl`). Zoom, arrange, the mini map and the
 * outline are a section of the ••• sheet, which the host owns.
 */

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
  /**
   * How tall this bar actually is, published to the shell as `--canvas-command-bar-space`
   * by whoever passes the ref — the band the prompt floats above.
   *
   * It is a MEASUREMENT and not a number this file could state, because the bar's height
   * is not this file's to know: a surface contributes Run, its readings and a width
   * switcher, the roster and the team band come and go, and the shell was carrying a
   * literal `66px` guess that the App surface's contribution overran by enough to draw
   * the bar straight over the prompt. See `useChromeSpace`.
   */
  hostRef?: (node: HTMLDivElement | null) => void;
}

export function CanvasCommandBar({
  surface,
  collapsed,
  onToggleCollapse,
  handlers,
  boardMenu,
  extras,
  hostRef,
}: CanvasCommandBarProps) {
  const t = useTranslations('creationCanvas');
  const showsActions = canvasChromeShows('actions', collapsed);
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
        <button
          type="button"
          className={styles.commandBarCollapse}
          data-testid="canvas-bar-collapse"
          aria-pressed={collapsed}
          aria-label={collapsed ? t('expandBar') : t('collapseBar')}
          title={collapsed ? t('expandBar') : t('collapseBar')}
          onClick={onToggleCollapse}
        >{collapsed ? <ExpandBarIcon /> : <CollapseBarIcon />}</button>
      </>,
    },
  };

  // Own drag offset: this bar is one of the floating cards someone might want to pull
  // clear of the board, and it already owns the node `hostRef` measures, so the two
  // refs merge onto the same element rather than one hook borrowing the other's node.
  const drag = usePanelDragOffset('commandBar');

  return (
    <div
      ref={mergeRefs(hostRef, drag.elementRef)}
      className={`${commandBarStyles.floatCard} ${commandBarStyles.commandBar}`}
      data-collapsed={collapsed ? 'true' : 'false'}
      data-surface={surface}
      data-testid="canvas-command-bar"
      role="toolbar"
      aria-label={t('commandBar')}
      style={drag.style}
    >
      <PanelDragHandle isMoved={drag.isMoved} {...drag.handleProps} />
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
