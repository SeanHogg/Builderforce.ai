/**
 * What a solid is, and where that puts it: the ONE reading of a `Solid` for both ways of drawing many of them, one instanced mesh
 * per shape (`InstancedSolids`) and one merged mesh (`MergedSolids`). A solid names a tone, not a colour, so a theme change repaints
 * and lays nothing out again. Design units; `y` is where a solid stands, not its middle. Pure.
 */

import { Color, Euler, Matrix4, Quaternion, Vector3 } from 'three';
import { UNIT_BOX, type Shape } from '../worldShapes';

export type SolidShape = 'box' | 'cyl' | 'cone' | 'roof' | 'ball' | 'rock' | 'dome' | 'ring' | 'prism';

export interface Solid<Tone extends string = string> {
    /**
     * Every shape fills its `w` × `h` × `d`. `roof`: four hipped sides, square, never turned. `rock`: a ball of twenty
     * flat faces. `dome`: the upper half of a ball.
     * `ring`: stands upright facing z, `w` and `h` wide, its tube `d` thick. `prism`: `outline`, `d` thick.
     */
    readonly shape: SolidShape;
    readonly x: number;
    readonly y: number;
    readonly z: number;
    readonly w: number;
    readonly h: number;
    readonly d: number;
    /** About the vertical, radians. */
    readonly turn?: number | undefined;
    /** About x and about z, radians. A ring tilts about its middle, every other shape about the middle of its foot. */
    readonly tilt?: readonly [x: number, z: number] | undefined;
    /** A box: the radius of its upright edges, design units. */
    readonly round?: number | undefined;
    /** A cylinder: its top as a share of its foot; 1 without one, 0 a point, more than 1 a funnel. */
    readonly top?: number | undefined;
    /** How many sides a cylinder (24) or a cone (7) has. */
    readonly sides?: number | undefined;
    /** A prism: its corners as shares of `w` (-0.5 to 0.5) and `h` (0 to 1): x, y, x, y, … */
    readonly outline?: readonly number[] | undefined;
    /** It gives its colour off: a light, a lit window. No light or shadow falls on it. */
    readonly unlit?: boolean | undefined;
    /** Its tone made lighter or darker. */
    readonly shade?: 'light' | 'deep' | undefined;
    readonly tone: Tone;
}

/** A share of a size, rounded so that equal looks are one geometry. */
const share = (part: number, whole: number): number => Math.round((part / whole) * 1000) / 1000;

const DOME: Shape = ['dome', 0.5, 24, 10];
const BALL: Shape = ['sphere', 0.5, 24, 16];
/** Twenty flat faces: a stone, a leaf, a hull. */
const ROCK: Shape = ['ico', 0.5, 0];
/** Its corners lie on the cube's once it is turned (`ROOF_TURN`). */
const ROOF: Shape = ['cone', Math.SQRT1_2, 1, 4];
const ROOF_TURN = Math.PI / 4;

/** The unit geometry a solid is a scaled copy of. */
export function solidShape({ shape, w, d, round, top = 1, sides, outline }: Omit<Solid, 'x' | 'y' | 'z' | 'tone'>): Shape {
    switch (shape) {
        case 'box': return round ? ['rounded', 1, 1, 1, Math.min(0.5, share(round, w)), Math.min(0.5, share(round, d))] : UNIT_BOX;
        case 'cyl': return ['cyl', share(top, 2), 0.5, 1, sides ?? 24];
        case 'cone': return ['cone', 0.5, 1, sides ?? 7];
        case 'roof': return ROOF;
        case 'ball': return BALL;
        case 'rock': return ROCK;
        case 'dome': return DOME;
        case 'ring': { const tube = share(d, w) / 2; return ['torus', 0.5 - tube, tube, 10, 36]; }
        case 'prism': return ['prism', 1, ...(outline ?? [])];
    }
}

/** How far a shape's own middle lies above its foot, as a share of its height: a dome and a prism are drawn from their foot up. */
const RISE: Readonly<Record<SolidShape, number>> = { box: 0.5, cyl: 0.5, cone: 0.5, roof: 0.5, ball: 0.5, rock: 0.5, dome: 0, ring: 0.5, prism: 0 };

const at = { matrix: new Matrix4(), turn: new Quaternion(), angles: new Euler(), middle: new Vector3(), size: new Vector3() };

/** The matrix that puts the unit geometry (`solidShape`) where the solid is. The module's scratch: read or copy it before the next call. */
export function solidMatrix({ shape, x, y, z, w, h, d, turn = 0, tilt }: Solid): Matrix4 {
    const { matrix, turn: q, angles, middle, size } = at;
    q.setFromEuler(angles.set(tilt?.[0] ?? 0, shape === 'roof' ? ROOF_TURN : turn, tilt?.[1] ?? 0));
    middle.set(0, h * RISE[shape], 0);
    if (shape !== 'ring') middle.applyQuaternion(q);
    middle.set(middle.x + x, middle.y + y, middle.z + z);
    // The dome's geometry is half as high as it is wide; a ring's tube is as thick across as it is deep.
    return matrix.compose(middle, q, size.set(w, shape === 'dome' ? h * 2 : h, shape === 'ring' ? w : d));
}

const WHITE = new Color(1, 1, 1);
const LIGHTER = 0.42, DEEPER = 0.62;

/** A solid's colour, written into `out`. */
export function solidColour<Tone extends string>({ tone, shade }: Pick<Solid<Tone>, 'tone' | 'shade'>, tones: Readonly<Record<Tone, string>>, out: Color): Color {
    out.set(tones[tone]);
    if (shade === 'light') return out.lerp(WHITE, LIGHTER);
    return shade === 'deep' ? out.multiplyScalar(DEEPER) : out;
}

/** What one instanced mesh can draw: the solids of one geometry and one material. */
export interface SolidGroup<Tone extends string> {
    readonly key: string;
    readonly shape: Shape;
    readonly unlit: boolean;
    readonly solids: readonly Solid<Tone>[];
}

/** The solids by geometry and light, in the order they first come. */
export function groupSolids<Tone extends string>(solids: readonly Solid<Tone>[]): SolidGroup<Tone>[] {
    const groups = new Map<string, { key: string; shape: Shape; unlit: boolean; solids: Solid<Tone>[] }>();
    for (const solid of solids) {
        const shape = solidShape(solid), unlit = solid.unlit === true, key = `${solid.shape}:${shape.join(',')}${unlit ? ':unlit' : ''}`;
        const group = groups.get(key);
        if (group) group.solids.push(solid); else groups.set(key, { key, shape, unlit, solids: [solid] });
    }
    return [...groups.values()];
}
