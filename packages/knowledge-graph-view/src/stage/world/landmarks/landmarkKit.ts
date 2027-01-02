/**
 * The landmarks' own materials in the kit of `solidKit.ts` (each tone by its name), and what they share: the lit slab one stands on
 * and a panel of status lights. What of a landmark holds still is such a list, drawn by `MergedSolids`; a part that moves, is
 * translucent or glows by what happens there stays a `Part`. Design units. Pure.
 */

import { solidKit, type PaintOf } from '../solids/solidKit';
import type { Solid } from '../solids/solidModel';
import type { Triple } from './landmarkSites';
import type { LandmarkTones } from './landmarkTones';

type Tone = keyof LandmarkTones;
export type LandmarkPaint = PaintOf<Tone>;
export type LandmarkPart = Solid<Tone>;

export const { box, cyl, ball, dome, ring, plate, each } = solidKit<Tone, Tone>((tone) => tone);
export { QUARTER, SIDES } from '../solids/solidKit';

/** A box of this size round this middle; `r` rounds its upright edges, `turn` is about the vertical. */
export const boxRound = (c: LandmarkPaint, [w, h, d]: Readonly<Triple>, [x, y, z]: Readonly<Triple>, r = 0, turn = 0): LandmarkPart =>
    box(c, x, y - h / 2, z, w, h, d, { r, ry: turn });

/** The slab a landmark stands on, `h` high: a dark foot, a rim of light in the landmark's own colour and a rounded top in the ground's. */
export const slab = (rim: Tone, w: number, d: number, h: number, x = 0, z = 0): LandmarkPart[] => [
    box('dark', x, 0, z, w - 0.1, h * 0.55, d - 0.1, { r: 0.4 }),
    box(`!${rim}`, x, h * 0.55, z, w, h * 0.15, d, { r: 0.45 }),
    box('pad', x, h * 0.7, z, w - 0.06, h * 0.3, d - 0.06, { r: 0.42 }),
];

/** Rows of small status lights on a south face, each row ending in one of the second colour. */
export const lights = (c: LandmarkPaint, last: LandmarkPaint, x: number, y: number, z: number, columns: number, rows: number): LandmarkPart[] =>
    Array.from({ length: columns * rows }, (_, i) => {
        const column = i % columns, row = Math.floor(i / columns);
        return box(column === columns - 1 ? last : c, x + (column - (columns - 1) / 2) * 0.13, y + row * 0.3, z, 0.07, 0.07, 0.03);
    });
