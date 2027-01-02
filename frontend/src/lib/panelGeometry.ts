/**
 * The panel's width arithmetic — pure, so the snap rule and the keyboard step are
 * each one function with a test and no DOM in sight.
 *
 * Exactly three named widths, never a fourth: a drag is live while it lasts and
 * SNAPS on release (PRD 21 §3.4; design `studio-canvas-unified.html` `#pGrip`).
 */

export type NamedPanelWidth = 'sheet' | 'wide' | 'full';

/** The order the keyboard steps through. */
export const PANEL_WIDTH_ORDER: readonly NamedPanelWidth[] = ['sheet', 'wide', 'full'];

/** Released narrower than this → `sheet`. */
export const SNAP_SHEET_BELOW_PX = 760;
/** Released within this of the host's full width → `full`. */
export const SNAP_FULL_WITHIN_PX = 40;
/** A drag never shrinks the panel below this, so the grip is never lost. */
export const MIN_DRAG_PX = 360;

/** Which named width a drag released at `px` settles on. */
export function snapPanelWidth({ px, hostWidth }: { px: number; hostWidth: number }): NamedPanelWidth {
  if (px < SNAP_SHEET_BELOW_PX) return 'sheet';
  if (px > hostWidth - SNAP_FULL_WITHIN_PX) return 'full';
  return 'wide';
}

/** One keyboard step along sheet ↔ wide ↔ full, clamped at the ends. */
export function stepPanelWidth(current: NamedPanelWidth, direction: 1 | -1): NamedPanelWidth {
  const at = PANEL_WIDTH_ORDER.indexOf(current);
  const next = Math.min(PANEL_WIDTH_ORDER.length - 1, Math.max(0, at + direction));
  return PANEL_WIDTH_ORDER[next] ?? current;
}

/** The live width while dragging: never under the minimum, never past the host. */
export function clampDragWidth(px: number, hostWidth: number): number {
  const room = Math.max(MIN_DRAG_PX, hostWidth);
  return Math.round(Math.max(MIN_DRAG_PX, Math.min(px, room)));
}
