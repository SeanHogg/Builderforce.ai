/**
 * The kit models are built with (the systems mockup's `B`, `C`, `S`, `R`, `P`): each call is one solid, painted by a short name.
 * `y` is the foot of a part; of a ball and a ring it is the middle. Design units, the front to the south (+z). Pure.
 */

import type { Solid } from './solidModel';

/** A material by its name: `!` in front gives its colour off, `+` behind is lighter and `-` darker. */
export type PaintOf<Name extends string> = `${'!' | ''}${Name}${'+' | '-' | ''}`;

/** Radians about x, y and z. */
export interface Turned { rx?: number; ry?: number; rz?: number }

export const QUARTER = Math.PI / 2;

const SHADES: Readonly<Record<string, 'light' | 'deep'>> = { '+': 'light', '-': 'deep' };

const turned = ({ rx = 0, ry = 0, rz = 0 }: Turned): Pick<Solid, 'turn' | 'tilt'> => ({ ...(ry && { turn: ry }), ...((rx || rz) && { tilt: [rx, rz] as const }) });

/** The kit for one set of materials: `toneOf` is the tone each name stands for. */
export function solidKit<Name extends string, Tone extends string>(toneOf: (name: Name) => Tone) {
    type Paint = PaintOf<Name>;
    type Part = Solid<Tone>;

    function painted(paint: Paint): Pick<Part, 'tone' | 'unlit' | 'shade'> {
        const unlit = paint.startsWith('!'), shade = SHADES[paint.slice(-1)];
        const name = paint.slice(unlit ? 1 : 0, shade ? -1 : undefined) as Name;
        return { tone: toneOf(name), ...(unlit && { unlit }), ...(shade && { shade }) };
    }

    /** A box; `r` rounds its upright edges. */
    const box = (c: Paint, x: number, y: number, z: number, w: number, h: number, d: number, o: Turned & { r?: number } = {}): Part =>
        ({ shape: 'box', x, y, z, w, h, d, ...painted(c), ...turned(o), ...(o.r && { round: o.r }) });

    /** A cylinder of radius `r` at its foot and `top` at its top. */
    const cyl = (c: Paint, x: number, y: number, z: number, r: number, h: number, top = r, sides = 28, o: Turned = {}): Part =>
        ({ shape: 'cyl', x, y, z, w: r * 2, h, d: r * 2, top: top / r, sides, ...painted(c), ...turned(o) });

    const ball = (c: Paint, x: number, y: number, z: number, r: number): Part =>
        ({ shape: 'ball', x, y: y - r, z, w: r * 2, h: r * 2, d: r * 2, ...painted(c) });

    /** The upper half of a ball. */
    const dome = (c: Paint, x: number, y: number, z: number, r: number): Part =>
        ({ shape: 'dome', x, y, z, w: r * 2, h: r, d: r * 2, ...painted(c) });

    /** A ring of radius `r` whose tube has the radius `tube`, upright until it is turned. */
    const ring = (c: Paint, x: number, y: number, z: number, r: number, tube: number, o: Turned = {}): Part => {
        const across = (r + tube) * 2;
        return { shape: 'ring', x, y: y - across / 2, z, w: across, h: across, d: tube * 2, ...painted(c), ...turned(o) };
    };

    /** A flat shape through `points` (x and y from the model's middle), `depth` thick round `z`, moved by `x` and `y`. */
    function plate(c: Paint, points: readonly (readonly [number, number])[], z: number, depth: number, x: number, y: number): Part {
        const xs = points.map(([px]) => px), ys = points.map(([, py]) => py);
        const west = Math.min(...xs), low = Math.min(...ys), w = Math.max(...xs) - west, h = Math.max(...ys) - low;
        return {
            shape: 'prism', x: x + west + w / 2, y: y + low, z, w, h, d: depth, ...painted(c),
            outline: points.flatMap(([px, py]) => [(px - west) / w - 0.5, (py - low) / h]),
        };
    }

    /** A gable roof across x. */
    const gable = (c: Paint, x: number, y: number, z: number, w: number, h: number, d: number): Part =>
        plate(c, [[-w / 2, 0], [w / 2, 0], [0, h]], z, d, x, y);

    /** The same part at each of these. */
    const each = <T>(at: readonly T[], make: (value: T, i: number) => Part | readonly Part[]): Part[] => at.flatMap(make);

    return { box, cyl, ball, dome, ring, plate, gable, each };
}

/** Both sides of a model. */
export const SIDES = [-1, 1] as const;
