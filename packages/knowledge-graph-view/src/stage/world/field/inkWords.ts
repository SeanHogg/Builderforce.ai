/**
 * A text mark as a picture that lies on the ground: how large it is and where its first letter stands. Pure, over a 2D context that
 * can measure, so it is tested with a recorder.
 */

import type { GroundStroke } from '../../../viewSpec/worldEditing';
import type { Paint2D } from '../board/canvasTexture';

const FONT = 'system-ui, sans-serif';
/** The letters' size in the picture, and the widest picture made. */
const LETTER_PX = 64;
const WIDEST_PX = 2048;
/** The picture's height and its baseline, in letter sizes: room for what hangs under the line. */
const ROWS = 1.4;
const BASELINE = 1;

export type WordsMark = GroundStroke & { text: NonNullable<GroundStroke['text']> };

export const isWords = (mark: GroundStroke): mark is WordsMark => !!mark.text?.words && mark.points.length > 0;

export interface WordsPicture {
    /** The picture, px, and its letters' size in it. */
    width: number;
    height: number;
    letter: number;
    /** On the ground, design units, from the drawing's centre: the picture's centre and size. */
    at: { x: number; z: number };
    size: { width: number; depth: number };
}

export function wordsPicture({ points, text }: WordsMark, ctx: Pick<Paint2D, 'font' | 'measureText'>): WordsPicture {
    ctx.font = `${LETTER_PX}px ${FONT}`;
    const full = Math.max(1, ctx.measureText(text.words).width);
    const shrink = Math.min(1, WIDEST_PX / full);
    const width = Math.ceil(full * shrink), letter = LETTER_PX * shrink;
    const size = { width: (full / LETTER_PX) * text.height, depth: ROWS * text.height };
    const foot = points[0]!;
    return {
        width, height: Math.ceil(letter * ROWS), letter, size,
        at: { x: foot.x + size.width / 2, z: foot.z + (ROWS / 2 - BASELINE) * text.height },
    };
}

/** Paints the words in white: the mark's colour and opacity are the material's. */
export function paintWords(ctx: Pick<Paint2D, 'font' | 'fillStyle' | 'fillText'>, words: string, letter: number): void {
    ctx.font = `${letter}px ${FONT}`;
    ctx.fillStyle = 'white';
    ctx.fillText(words, 0, letter * BASELINE);
}
