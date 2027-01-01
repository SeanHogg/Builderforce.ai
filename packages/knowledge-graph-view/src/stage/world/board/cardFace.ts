/**
 * How large a card's painted face is: in proportion to the card, and coarser as the board fills, so five hundred cards cost no
 * more texture memory than the sixty that show at full sharpness. Pure.
 */

import { BOARD } from './boardLayout';
import { CARD_TEXTURE } from './cardTexture';

export interface CardSize { width: number; depth: number }

/** A card on the board's own slot. */
export const CARD_SIZE: CardSize = { width: BOARD.cardWidth, depth: BOARD.cardDepth };

/** Full sharpness up to the first count, then each step's share of it. */
const SHARPNESS = [{ upTo: 60, scale: 1 }, { upTo: 200, scale: 0.5 }, { upTo: Infinity, scale: 0.375 }] as const;
/** No face is painted longer than this on a side (design px, before sharpness). */
const FACE_MAX = 1024;

export function cardSharpness(count: number): number {
    return SHARPNESS.find((step) => count <= step.upTo)!.scale;
}

/** The face's drawing size in the design's pixels: text keeps its size on a wider card instead of stretching. */
export function cardFaceSize({ width, depth }: CardSize): { width: number; height: number } {
    const perUnit = Math.min(CARD_TEXTURE.width / BOARD.cardWidth, FACE_MAX / Math.max(width, depth));
    return { width: Math.round(width * perUnit), height: Math.round(depth * perUnit) };
}
