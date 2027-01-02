/**
 * The parts of a board object in the World (the design's `model`): the platform every object stands on, and the seven models that
 * stand on it. Sizes are the design's, for a platform `PLATFORM.width` × `PLATFORM.depth`; a model's foot is at y 0. A part is in the
 * object's own colour (`own`, and darker shades of it) or in one that is the same on every object. Pure data.
 */

import { Color } from 'three';
import type { WorldColors, WorldTone } from '../../../../scene/themeTokens';
import { solidKit } from '../../solids/solidKit';
import type { Solid } from '../../solids/solidModel';

/** The shades of the object's own colour. A mesh of them is painted in greys and takes the colour of each object it draws. */
export type OwnTone = 'own' | 'ownMid' | 'ownDeep';
const OWN_LIGHT: Readonly<Record<OwnTone, number>> = { own: 1, ownMid: 0.64, ownDeep: 0.34 };
export type ModelTone = OwnTone | Extract<WorldTone, 'objectBase' | 'objectDeck' | 'objectBand' | 'objectTop' | 'objectInk' | 'objectPaper' | 'objectPale'>;

export interface ModelPart extends Solid<ModelTone> {
    /** Too small to see from afar: it is left out there. */
    readonly small?: boolean;
}

export const isOwn = (tone: ModelTone): tone is OwnTone => Object.hasOwn(OWN_LIGHT, tone);

/** What each tone paints: the world's own, and the greys that stand for the object's colour. */
export function modelTones(world: WorldColors): Record<ModelTone, string> {
    const { objectBase, objectDeck, objectBand, objectTop, objectInk, objectPaper, objectPale } = world, grey = new Color();
    const shade = (tone: OwnTone) => `#${grey.setScalar(OWN_LIGHT[tone]).getHexString()}`;
    return { objectBase, objectDeck, objectBand, objectTop, objectInk, objectPaper, objectPale, own: shade('own'), ownMid: shade('ownMid'), ownDeep: shade('ownDeep') };
}

/** `lean` tilts a box to its side, radians. */
interface Extra { readonly round?: number; readonly unlit?: boolean; readonly small?: boolean; readonly lean?: number }

const kit = solidKit<ModelTone, ModelTone>((tone) => tone);

/** A box by its middle, as the design gives them: the kit's stands, and leans, on its foot. */
const box = (tone: ModelTone, x: number, y: number, z: number, w: number, h: number, d: number, { round, unlit, small, lean = 0 }: Extra = {}): ModelPart => ({
    ...kit.box(unlit ? `!${tone}` : tone, x + Math.sin(lean) * h / 2, y - Math.cos(lean) * h / 2, z, w, h, d, { rz: lean, r: round }),
    ...(small && { small }),
});
/** An upright disc of this radius by its middle. */
const disc = (tone: ModelTone, y: number, radius: number, h: number, { unlit }: Pick<Extra, 'unlit'> = {}): ModelPart =>
    kit.cyl(unlit ? `!${tone}` : tone, 0, y - h / 2, 0, radius, h, radius, 32);
/** A small light. */
const light = (tone: ModelTone, x: number, y: number, z: number, radius: number): ModelPart =>
    ({ ...kit.cyl(`!${tone}`, x, y - radius, z, radius, radius * 2, radius, 10), small: true });
const times = (count: number, make: (i: number) => ModelPart | ModelPart[]): ModelPart[] => Array.from({ length: count }, (_, i) => i).flatMap(make);

/** The platform's footprint, and how high its top is. */
export const PLATFORM = { width: 3.7, depth: 3.3, top: 0.58 } as const;

export const PLATFORM_PARTS: readonly ModelPart[] = [
    box('objectBase', 0, 0.115, 0, 3.7, 0.22, 3.3, { round: 0.55 }),
    box('objectBand', 0, 0.36, 0, 3.55, 0.19, 3.15, { round: 0.48 }),
    box('objectDeck', 0, 0.47, 0, 3.19, 0.06, 2.8, { round: 0.4 }),
    box('objectTop', 0, 0.53, 0, 2.85, 0.1, 2.39, { round: 0.32 }),
    ...[-1.45, 1.45].flatMap((x) => [-1.27, 1.27].map((z): ModelPart => ({ ...light('own', x, 0.51, z, 0.055), y: 0.46, h: 0.095 }))),
];

/** The glowing rim: its middle, and how thick it is on an object that is selected and on the others. */
export const RIM = { y: 0.24, selected: 0.14, plain: 0.054 } as const;
/** One unit thick, so each object's copy is given its thickness. */
export const RIM_PARTS: readonly ModelPart[] = [box('own', 0, 0, 0, 3.61, 1, 3.21, { round: 0.52, unlit: true })];

function figure(x: number, z: number): ModelPart[] {
    return [
        box('ownMid', x, 0.42, z, 0.62, 0.84, 0.4, { round: 0.08 }),
        box('own', x, 1.25, z, 0.84, 0.86, 0.46, { round: 0.1 }),
        box('own', x, 2.06, z, 0.74, 0.7, 0.7, { round: 0.1 }),
        ...[-1, 1].flatMap((side) => [
            box('ownMid', x + side * 0.55, 1.27, z, 0.22, 0.8, 0.34, { round: 0.06 }),
            box('objectInk', x + side * 0.17, 2.1, z + 0.36, 0.12, 0.18, 0.04),
        ]),
    ];
}

const SHEETS = ['own', 'ownMid', 'ownDeep'] as const;
const BARS = [[0.95, 'ownDeep'], [1.65, 'ownMid'], [1.34, 'ownDeep'], [2.57, 'own']] as const;
const SAID = [[0, 1.95, 1.7], [-0.2, 1.62, 1.3], [-0.42, 1.29, 0.86]] as const;

export const OBJECT_MODELS = {
    /** Stored data: three discs, one on the other. */
    discs: [
        ...times(3, (i) => {
            const y = i * 0.72 + 0.36;
            return [
                disc('objectBand', y, 1.08, 0.7), disc('ownMid', y + 0.04, 1.09, 0.45), disc('own', y + 0.285, 1.095, 0.05, { unlit: true }),
                ...times(3, (j) => light('objectPale', 0.28 + j * 0.17, y, 1.04 - j * 0.075, 0.049)),
            ];
        }),
        disc('own', 2.18, 1.08, 0.11), disc('ownMid', 2.245, 0.86, 0.03), disc('own', 2.27, 0.7, 0.03),
    ],
    /** Numbers: four bars. */
    bars: BARS.flatMap(([h, tone], i) => {
        const x = i * 0.65 - 0.97;
        return [
            box(tone, x, h / 2, 0, 0.51, h, 1.35, { round: 0.09 }),
            box('objectPale', x, h, 0, 0.5, 0.04, 1.34, { round: 0.09, unlit: true }),
            ...times(Math.floor((h - 0.2) / 0.26), (line) => box('objectPale', x, 0.2 + line * 0.26, 0.68, 0.32, 0.045, 0.02, { unlit: true, small: true })),
        ];
    }),
    /** What is said: a bubble with its words. */
    bubble: [
        box('own', 0, 1.62, 0, 2.6, 1.7, 0.95, { round: 0.4 }),
        box('ownMid', -0.62, 0.62, 0, 0.5, 0.7, 0.5, { round: 0.1, lean: 0.6 }),
        ...SAID.map(([x, y, w]) => box('objectPale', x, y, 0.49, w, 0.16, 0.05)),
    ],
    /** What is written: three sheets, the first one's lines, and the stand they lean in. */
    sheets: [
        ...SHEETS.map((tone, i) => box(tone, 0, 1.12 + i * 0.12, 0.38 - i * 0.47, 1.94, 2.24, 0.35, { round: 0.14 })),
        box('objectPaper', 0, 1.24, 0.57, 1.6, 1.65, 0.03),
        ...times(5, (i) => box(i ? 'objectBand' : 'own', i === 4 ? -0.22 : 0, 1.8 - i * 0.27, 0.6, i === 4 ? 0.81 : 1.25, i ? 0.068 : 0.15, 0.03)),
        box('ownMid', 0, 0.16, 0.69, 2.42, 0.32, 0.56, { round: 0.12 }),
    ],
    figure: figure(0, 0),
    team: [...figure(-0.85, -0.35), ...figure(0.85, -0.35), ...figure(0, 0.35)],
    /** What is opened and used: a screen on its post. */
    screen: [
        box('objectBand', 0, 0.62, 0, 0.43, 1.23, 0.44),
        box('own', 0, 1.37, 0, 2.65, 1.79, 0.62, { round: 0.2 }),
        box('objectInk', 0, 1.32, 0.32, 2.33, 1.33, 0.03),
        ...times(3, (i) => light('objectPale', -1 + i * 0.16, 2.12, 0.31, 0.047)),
        box('own', 0.55, 1.32, 0.37, 0.85, 0.96, 0.04),
        ...times(3, (i) => box('objectPale', -0.51, 1.69 - i * 0.2, 0.36, 0.85, 0.07, 0.03, { unlit: true, small: true })),
        box('own', -0.68, 0.99, 0.37, 0.52, 0.19, 0.04),
    ],
} as const satisfies Record<string, readonly ModelPart[]>;

export type ObjectModelName = keyof typeof OBJECT_MODELS;

const topOf = (parts: readonly ModelPart[]): number => parts.reduce((top, { y, h }) => Math.max(top, y + h), 0);

/** How high each model is above its platform. */
export const MODEL_HEIGHTS = Object.fromEntries(Object.entries(OBJECT_MODELS).map(([name, parts]) => [name, topOf(parts)])) as Readonly<Record<ObjectModelName, number>>;
