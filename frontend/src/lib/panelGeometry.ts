/**
 * The panel's width arithmetic — pure, so the snap rule, the keyboard step and the
 * anchored layout are each one function with a test and no DOM in sight.
 *
 * Exactly three named widths, never a fourth: a drag is live while it lasts and
 * SNAPS on release (PRD 21 §3.4; design `studio-canvas-unified.html` `#pGrip`).
 */

export type NamedPanelWidth = 'sheet' | 'wide' | 'full';

/** The order the keyboard steps through. */
export const PANEL_WIDTH_ORDER: readonly NamedPanelWidth[] = ['sheet', 'wide', 'full'];

/** Released narrower than this → `sheet`. */
export const SNAP_SHEET_BELOW_PX = 760;
/** Released within this of the host's full width (and not anchored) → `full`. */
export const SNAP_FULL_WITHIN_PX = 40;
/** A drag never shrinks the panel below this, so the grip is never lost. */
export const MIN_DRAG_PX = 360;
/** An anchored `sheet` is capped here — it sits beside the Brain, not over the board. */
export const ANCHORED_SHEET_MAX_PX = 560;

/** Which named width a drag released at `px` settles on. */
export function snapPanelWidth({ px, hostWidth, anchored }: { px: number; hostWidth: number; anchored: boolean }): NamedPanelWidth {
  if (px < SNAP_SHEET_BELOW_PX) return 'sheet';
  if (!anchored && px > hostWidth - SNAP_FULL_WITHIN_PX) return 'full';
  return 'wide';
}

/** One keyboard step along sheet ↔ wide ↔ full, clamped at the ends. */
export function stepPanelWidth(current: NamedPanelWidth, direction: 1 | -1): NamedPanelWidth {
  const at = PANEL_WIDTH_ORDER.indexOf(current);
  const next = Math.min(PANEL_WIDTH_ORDER.length - 1, Math.max(0, at + direction));
  return PANEL_WIDTH_ORDER[next] ?? current;
}

/** The live width while dragging: never under the minimum, never past the host. */
export function clampDragWidth(px: number, hostWidth: number, anchorOffset = 0): number {
  const room = Math.max(MIN_DRAG_PX, hostWidth - anchorOffset);
  return Math.round(Math.max(MIN_DRAG_PX, Math.min(px, room)));
}

/**
 * Whether a panel sits beside the Brain. It needs somewhere to sit (`anchorStart`),
 * a desktop viewport (the three widths exist), a NAMED width (a raw CSS length is an
 * unported surface that keeps its own geometry) and anything but `full`, which
 * covers the dock by definition.
 */
export function isPanelAnchored({ anchorStart, width, wideViewport }: {
  anchorStart: string | null | undefined;
  width: string;
  wideViewport: boolean;
}): boolean {
  return Boolean(anchorStart) && wideViewport && (width === 'sheet' || width === 'wide');
}

/** An anchored panel's width: `sheet` is capped, `wide` takes the rest of the stage. */
export function anchoredPanelWidth(width: 'sheet' | 'wide', anchorStart: string): string {
  const rest = `calc(100% - ${anchorStart})`;
  return width === 'sheet' ? `min(${ANCHORED_SHEET_MAX_PX}px, ${rest})` : rest;
}
