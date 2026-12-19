/**
 * The board's low pad (M:1566): a 6 cm slab under the cards, in the plaza's colour, drawn as one landmark `Part`. A pure
 * visual: the layer (`BoardLayer`) lays it out (`boardPadFor`) and wraps it in the board's interaction tag; it reads no
 * context.
 */

import { Part } from '../landmarks/parts';
import type { BoardPadRect } from './boardLayout';

const PAD_HEIGHT = 0.06;

export interface BoardPadProps {
    /** Where the pad lies and its size, design units (`boardPadFor`). */
    pad: BoardPadRect;
    /** The pad's resolved theme colour (`colors.plaza`). */
    color: string;
}

export function BoardPad({ pad, color }: BoardPadProps) {
    // The pad takes the sun's shadow; a 6 cm slab casts none worth drawing.
    return <Part shape={['box', pad.width, PAD_HEIGHT, pad.depth]} color={color} at={[pad.x, PAD_HEIGHT / 2, pad.z]} shadow="receive" />;
}
