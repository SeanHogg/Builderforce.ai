/**
 * The kit the towns' places are built with (the systems mockup's `B`, `C`, `S`, `R`, `P`, `wins`, `mini`): each call is one solid, or
 * a few. `y` is the foot of a part; of a ball and a ring it is the middle. Design units, for a place on a lot of scale 1, its front
 * to the south (+z). Pure.
 */

import type { WorldTone } from '../../../../scene/themeTokens';
import type { Solid } from '../../solids/solidModel';

/** `hue` is the town's own colour. */
export type BuildingTone = 'hue' | WorldTone;
export type BuildingPart = Solid<BuildingTone>;

/** The materials by the letters the models are written in. */
const TONES = {
    h: 'hue', w: 'townWall', g: 'townGrey', d: 'townSlate', k: 'townInk', lit: 'townLit', gold: 'townGold', wood: 'townWood', red: 'townRed', glass: 'townGlass',
    idea: 'areaIdea', make: 'areaMake', run: 'areaRun', reach: 'areaReach',
} as const satisfies Record<string, BuildingTone>;

/** A material: `!` in front gives its colour off, `+` behind is lighter and `-` darker. */
export type Paint = `${'!' | ''}${keyof typeof TONES}${'+' | '-' | ''}`;

const SHADES: Readonly<Record<string, 'light' | 'deep'>> = { '+': 'light', '-': 'deep' };

function painted(paint: Paint): Pick<BuildingPart, 'tone' | 'unlit' | 'shade'> {
    const unlit = paint.startsWith('!'), shade = SHADES[paint.slice(-1)];
    const name = paint.slice(unlit ? 1 : 0, shade ? -1 : undefined) as keyof typeof TONES;
    return { tone: TONES[name], ...(unlit && { unlit }), ...(shade && { shade }) };
}

export interface Turned { rx?: number; ry?: number; rz?: number }

const turned = ({ rx = 0, ry = 0, rz = 0 }: Turned): Pick<BuildingPart, 'turn' | 'tilt'> => ({ ...(ry && { turn: ry }), ...((rx || rz) && { tilt: [rx, rz] as const }) });

/** A box; `r` rounds its upright edges. */
export const box = (c: Paint, x: number, y: number, z: number, w: number, h: number, d: number, o: Turned & { r?: number } = {}): BuildingPart =>
    ({ shape: 'box', x, y, z, w, h, d, ...painted(c), ...turned(o), ...(o.r && { round: o.r }) });

/** A cylinder of radius `r` at its foot and `top` at its top. */
export const cyl = (c: Paint, x: number, y: number, z: number, r: number, h: number, top = r, sides = 28, o: Turned = {}): BuildingPart =>
    ({ shape: 'cyl', x, y, z, w: r * 2, h, d: r * 2, top: top / r, sides, ...painted(c), ...turned(o) });

export const ball = (c: Paint, x: number, y: number, z: number, r: number): BuildingPart =>
    ({ shape: 'ball', x, y: y - r, z, w: r * 2, h: r * 2, d: r * 2, ...painted(c) });

/** The upper half of a ball. */
export const dome = (c: Paint, x: number, y: number, z: number, r: number): BuildingPart =>
    ({ shape: 'dome', x, y, z, w: r * 2, h: r, d: r * 2, ...painted(c) });

/** A ring of radius `r` whose tube has the radius `tube`, upright until it is turned. */
export const ring = (c: Paint, x: number, y: number, z: number, r: number, tube: number, o: Turned = {}): BuildingPart => {
    const across = (r + tube) * 2;
    return { shape: 'ring', x, y: y - across / 2, z, w: across, h: across, d: tube * 2, ...painted(c), ...turned(o) };
};

/** A flat shape through `points` (x and y from the place's middle), `depth` thick round `z`, moved by `x` and `y`. */
export function plate(c: Paint, points: readonly (readonly [number, number])[], z: number, depth: number, x: number, y: number): BuildingPart {
    const xs = points.map(([px]) => px), ys = points.map(([, py]) => py);
    const west = Math.min(...xs), low = Math.min(...ys), w = Math.max(...xs) - west, h = Math.max(...ys) - low;
    return {
        shape: 'prism', x: x + west + w / 2, y: y + low, z, w, h, d: depth, ...painted(c),
        outline: points.flatMap(([px, py]) => [(px - west) / w - 0.5, (py - low) / h]),
    };
}

/** A gable roof across x. */
export const gable = (c: Paint, x: number, y: number, z: number, w: number, h: number, d: number): BuildingPart =>
    plate(c, [[-w / 2, 0], [w / 2, 0], [0, h]], z, d, x, y);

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

/** The same part at each of these. */
export const each = <T>(at: readonly T[], make: (value: T, i: number) => BuildingPart | readonly BuildingPart[]): BuildingPart[] => at.flatMap(make);
/** Both sides of a place. */
export const SIDES = [-1, 1] as const;
export const QUARTER = Math.PI / 2;
