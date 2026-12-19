/**
 * The board behind the HQ, in the design's units (the layer scales them by `U`): its cards lying flat in rows of three
 * (M:1086-1092, M:1567-1574), the pad under them, its caption and the band colour of each card. Pure, so the arrangement is
 * tested without a canvas.
 */

import type { ThemeColors, WorldColors } from '../../../scene/themeTokens';
import { cardBand } from './cardTexture';

/** The board: cards 3.6 × 2.4 lying flat, three to a row, 4.2 apart, rows 3.4 apart from z = −13.6 (M:1086-1092, M:1567). */
export const BOARD = {
    cardWidth: 3.6,
    cardDepth: 2.4,
    columns: 3,
    pitchX: 4.2,
    pitchZ: 3.4,
    firstZ: -13.6,
    width: 14.4,
    /** The pad's margin round the card rows, front to back. */
    margin: 0.8,
    /** A card lies this high, just above the pad (0.06). */
    cardY: 0.08,
} as const;

/** A ground spot, design units. */
export interface Slot { x: number; z: number }

/** Each card's centre: rows of `BOARD.columns`, every row centred (a short last row too, as in the design's second row). */
export function cardSlots(count: number): Slot[] {
    const slots: Slot[] = [];
    for (let i = 0; i < count; i++) {
        const row = Math.floor(i / BOARD.columns);
        const inRow = Math.min(BOARD.columns, count - row * BOARD.columns);
        const k = i % BOARD.columns;
        slots.push({ x: (k - (inRow - 1) / 2) * BOARD.pitchX, z: BOARD.firstZ - row * BOARD.pitchZ });
    }
    return slots;
}

/** The pad's ground rectangle, design units: its centre (`x`, `z`) and its size. */
export interface BoardPadRect { x: number; z: number; width: number; depth: number }

/** The pad under the cards: the design's 14.4 × 7.6 for two rows, one row deeper per extra row; null with no card. */
export function boardPad(count: number): BoardPadRect | null {
    if (count <= 0) return null;
    const rows = Math.ceil(count / BOARD.columns);
    const depth = rows * BOARD.pitchZ + BOARD.margin;
    return { x: 0, z: BOARD.firstZ - ((rows - 1) * BOARD.pitchZ) / 2, width: BOARD.width, depth };
}

/**
 * The ONE board-pad rule: the pad for a host with `boardRowCount` board rows and `cardCount` cards. A board row lays the pad
 * even with no card (one card's row deep); without a board row the pad lies under the cards alone; with neither, null.
 * The pad's anchor (its plate) stands only for board rows: a caller that needs the rows gates on `boardRowCount` itself.
 */
export function boardPadFor(boardRowCount: number, cardCount: number): BoardPadRect | null {
    return boardPad(boardRowCount > 0 ? Math.max(cardCount, 1) : cardCount);
}

/** Where the board's caption sits: in front of the first row (M:1568), just above the pad. */
export const BOARD_CAPTION_Z = -11.2;
export const BOARD_CAPTION_Y = 0.2;

/** Each card's band colour, in the board's order: the world's site colours in turn, the theme accent before they are read. */
export function boardBands(count: number, colors: Pick<ThemeColors, 'accent'>, world: WorldColors | null): string[] {
    return Array.from({ length: count }, (_, i) => (world ? cardBand(i, world) : colors.accent));
}
