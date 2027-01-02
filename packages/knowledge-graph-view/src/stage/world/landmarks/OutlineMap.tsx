/**
 * The accessible canvas outline (a text outline of everything on the canvas, for screen readers and the keyboard): a
 * directory signpost. A lit slab, two posts holding an upright board whose face carries stacked line bars indented like a
 * tree (an outline, a table of contents), and an "i" info disc on top that glows while an agent is here.
 */

import { MergedSolids } from '../solids/MergedSolids';
import { Part } from './parts';
import { ball, boxRound, each, ring, slab, type LandmarkPart } from './landmarkKit';
import type { Triple } from './landmarkSites';
import type { LandmarkProps } from './types';

/** The board: centre and size (mockup units). Its face sits just in front of it. */
export const OUTLINE_BOARD = { at: [0, 3.2, 0] as Triple, size: [2.8, 2.2, 0.12] as Triple } as const;
export const OUTLINE_FACE = { at: [0, 3.2, 0.08] as Triple, size: [2.6, 2.0, 0.04] as Triple } as const;
export const OUTLINE_SLAB = { at: [0, 0.1, 0] as Triple, size: [2.4, 0.2, 1.4] as Triple } as const;
/** The posts: one shape, two places. */
export const OUTLINE_POST = { size: [0.16, 2.0, 0.16] as Triple, at: [[-1.1, 1.2, 0], [1.1, 1.2, 0]] as readonly Triple[] } as const;
/** The info disc on top (a cylinder turned to face forward) and its "i" (stem and dot). */
export const OUTLINE_DISC = { at: [0, 4.6, 0] as Triple, radius: 0.32, depth: 0.08 } as const;
export const OUTLINE_I_STEM = { at: [0, 4.53, 0.06] as Triple, size: [0.07, 0.2, 0.03] as Triple } as const;
export const OUTLINE_I_DOT = { at: [0, 4.73, 0.06] as Triple, radius: 0.05 } as const;

/** The outline's rows top to bottom, each its tree depth (0 = a heading). */
export const OUTLINE_ROW_DEPTHS = [0, 1, 2, 1, 0, 1] as const;
/** A row's bar width by depth: deeper rows are shorter (descending widths). */
export const OUTLINE_LINE_WIDTH = [1.9, 1.5, 1.1] as const;
export const OUTLINE_LINE_HEIGHT = 0.12;
export const OUTLINE_LINE_DEPTH = 0.04;
const TOP_ROW_Y = 3.95;
const ROW_STEP = 0.3;
const LEFT_EDGE = -1.1;
const INDENT = 0.3;
const LINE_Z = 0.12;

/** Each depth's bars, placed: left-aligned at the depth's indent, one per row of that depth. */
export const OUTLINE_LINES: readonly (readonly Triple[])[] = OUTLINE_LINE_WIDTH.map((width, depth) =>
    OUTLINE_ROW_DEPTHS.flatMap((d, row): Triple[] => d === depth
        ? [[LEFT_EDGE + depth * INDENT + width / 2, TOP_ROW_Y - row * ROW_STEP, LINE_Z]]
        : []));

/** The disc's glow at rest and while an agent is here. */
export const OUTLINE_GLOW = { idle: 0.1, busy: 0.7 } as const;

export const DISC_TURN: Triple = [Math.PI / 2, 0, 0];

const LINE_TONES = ['blue', 'teal', 'steel'] as const;
const [FACE_W, FACE_H] = OUTLINE_FACE.size, [, FACE_Y] = OUTLINE_FACE.at;

export const SOLIDS: readonly LandmarkPart[] = [
    ...slab('blue', OUTLINE_SLAB.size[0], OUTLINE_SLAB.size[2], OUTLINE_SLAB.size[1]),
    ...each(OUTLINE_POST.at, (at) => boxRound('steel', OUTLINE_POST.size, at, 0.05)),
    boxRound('dark', OUTLINE_BOARD.size, OUTLINE_BOARD.at, 0.05),
    // A line of light round the face.
    boxRound('!blue', [FACE_W + 0.08, FACE_H + 0.08, 0.02], [0, FACE_Y, 0.065]),
    boxRound('pale', OUTLINE_FACE.size, OUTLINE_FACE.at),
    // Each row: its mark and its bar.
    ...OUTLINE_LINES.flatMap((row, depth) => each(row, (at) => [
        boxRound(LINE_TONES[depth]!, [OUTLINE_LINE_WIDTH[depth]!, OUTLINE_LINE_HEIGHT, OUTLINE_LINE_DEPTH], at),
        boxRound('slate', [0.07, 0.07, OUTLINE_LINE_DEPTH], [at[0] - OUTLINE_LINE_WIDTH[depth]! / 2 - 0.1, at[1], at[2]]),
    ])),
    ring('pale', OUTLINE_DISC.at[0], OUTLINE_DISC.at[1], OUTLINE_DISC.at[2], 0.35, 0.04),
    boxRound('white', OUTLINE_I_STEM.size, OUTLINE_I_STEM.at), ball('white', ...OUTLINE_I_DOT.at, OUTLINE_I_DOT.radius),
];

export function OutlineMap({ tones: t, busy }: LandmarkProps) {
    return <>
        <MergedSolids name="outline" solids={SOLIDS} tones={t} shadow="both" />
        <Part shape={['cyl', OUTLINE_DISC.radius, OUTLINE_DISC.radius, OUTLINE_DISC.depth, 24]} color={t.blue}
            at={OUTLINE_DISC.at} rotation={DISC_TURN}
            surface={{ emissive: t.blue, emissiveIntensity: busy ? OUTLINE_GLOW.busy : OUTLINE_GLOW.idle }} />
    </>;
}
