/**
 * The towns' own materials in the kit of `solidKit.ts`, and the small things their places share (the systems mockup's `wins`, `mini`).
 * Design units, for a place on a lot of scale 1, its front to the south (+z). Pure.
 */

import type { WorldTone } from '../../../../scene/themeTokens';
import { solidKit, type PaintOf } from '../../solids/solidKit';
import type { Solid } from '../../solids/solidModel';

/** `hue` is the town's own colour. */
export type BuildingTone = 'hue' | WorldTone;
export type BuildingPart = Solid<BuildingTone>;

/** The materials by the letters the models are written in. */
const TONES = {
    h: 'hue', w: 'townWall', g: 'townGrey', d: 'townSlate', k: 'townInk', lit: 'townLit', gold: 'townGold', wood: 'townWood', red: 'townRed', glass: 'townGlass',
    idea: 'areaIdea', make: 'areaMake', run: 'areaRun', reach: 'areaReach',
} as const satisfies Record<string, BuildingTone>;

/** A material by its letter, lit (`!`), lighter (`+`) or darker (`-`). */
export type Paint = PaintOf<keyof typeof TONES>;

export const { box, cyl, ball, dome, ring, plate, gable, each } = solidKit<keyof typeof TONES, BuildingTone>((name) => TONES[name]);
export { QUARTER, SIDES } from '../../solids/solidKit';

/** Rows of windows on a south wall, one in four of them dark. */
export const windows = (x: number, y: number, z: number, pitch: number, rows: number, columns: number, rise = 0.5): BuildingPart[] =>
    Array.from({ length: rows * columns }, (_, n) => {
        const row = Math.floor(n / columns), column = n % columns;
        return box((row * 3 + column) % 4 ? '!lit' : 'd', x + (column - (columns - 1) / 2) * pitch, y + row * rise, z, pitch * 0.55, 0.26, 0.05);
    });

/** One of the small agents that stand in front of a place. */
export const figure = (c: Paint, x: number, z: number): BuildingPart[] => [
    box(c, x, 0.12, z, 0.42, 0.42, 0.32, { r: 0.1 }), box('w', x, 0.58, z, 0.5, 0.38, 0.4, { r: 0.12 }), box('k', x, 0.67, z + 0.2, 0.36, 0.18, 0.04),
    box('!lit', x - 0.09, 0.72, z + 0.225, 0.07, 0.08, 0.02), box('!lit', x + 0.09, 0.72, z + 0.225, 0.07, 0.08, 0.02),
    cyl(c, x, 0.96, z, 0.025, 0.16), ball(c, x, 1.15, z, 0.06),
];
