/** Gap between a tour's card and what it stands beside: the host's bottom-left corner (the design's `.tour`), or a control it stands above. */
export const ANCHOR_INSET = 16;
/** What a card always has of the window's height: one with more to say scrolls inside itself (`SectionTour.module.css`). */
export const CARD_ROOM = 120;

export interface TourAnchor { left: number; bottom: number }
/** The edges of something on screen, as `getBoundingClientRect` gives them. */
export type Edges = Pick<DOMRect, 'top' | 'right' | 'bottom' | 'left'>;

/**
 * Where a card stands that is this size with all it says on show: in the host's bottom-left corner, or above `keepClear` where the
 * corner would put it over that. Pixels from the left and the bottom of the window. It goes no higher than leaves it `CARD_ROOM`.
 */
export function tourAnchor(host: Edges, card: { width: number; height: number }, windowHeight: number, keepClear: Edges | null): TourAnchor {
  const left = Math.max(ANCHOR_INSET, host.left + ANCHOR_INSET);
  const bottom = Math.max(ANCHOR_INSET, windowHeight - host.bottom + ANCHOR_INSET);
  if (!keepClear) return { left, bottom };
  const cardBottom = windowHeight - bottom;
  const apart = keepClear.left >= left + card.width || keepClear.right <= left
    || keepClear.top >= cardBottom || keepClear.bottom <= cardBottom - card.height;
  if (apart) return { left, bottom };
  const above = windowHeight - keepClear.top + ANCHOR_INSET;
  const highest = windowHeight - ANCHOR_INSET - Math.min(card.height, CARD_ROOM);
  return { left, bottom: Math.max(bottom, Math.min(above, highest)) };
}
