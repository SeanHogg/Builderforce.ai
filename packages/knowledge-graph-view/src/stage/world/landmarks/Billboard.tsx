/**
 * Paid media (the advertising campaigns): a roadside billboard. Two steel posts on footings carry a framed panel whose
 * face shows a plain ad composition: a lit edge, a coloured band, a round "logo" disc, two text lines and a row of bars (no real
 * brand). A catwalk under the panel holds two lamp heads aimed at the face; the lamps glow, brighter while an agent works here.
 * It holds still (no idle loop), so reduced motion changes nothing.
 */

import { MergedSolids } from '../solids/MergedSolids';
import { Repeat } from './parts';
import { ball, box, boxRound, cyl, each, QUARTER, SIDES, slab, type LandmarkPaint, type LandmarkPart } from './landmarkKit';
import type { Shape } from '../worldShapes';
import type { Triple } from './landmarkSites';
import type { LandmarkProps } from './types';

/** A single part of the billboard: its shape and where its centre sits (mockup units, ground at y = 0). */
export interface BillboardPart {
    readonly shape: Shape;
    readonly at: Triple;
}

/** The repeated parts: one shape, several places (module constants, so the instance matrices are written once). */
export interface BillboardRepeat {
    readonly shape: Shape;
    readonly at: readonly Triple[];
}

export const POSTS: BillboardRepeat = { shape: ['box', 0.25, 3, 0.25], at: [[-1.6, 1.5, 0], [1.6, 1.5, 0]] };
export const FOOTINGS: BillboardRepeat = { shape: ['cyl', 0.3, 0.35, 0.2, 16], at: [[-1.6, 0.1, 0], [1.6, 0.1, 0]] };
/** The frame behind the face, and the face itself just proud of it. */
export const FRAME: BillboardPart = { shape: ['box', 5.2, 2.4, 0.2], at: [0, 3.4, 0] };
export const FACE: BillboardPart = { shape: ['box', 4.9, 2.1, 0.04], at: [0, 3.4, 0.12] };
/** The ad: a band across the top, a logo disc (a flat cylinder turned to face out) and two text lines. */
export const BAND: BillboardPart = { shape: ['box', 4.9, 0.45, 0.02], at: [0, 4.2, 0.15] };
export const LOGO: BillboardPart = { shape: ['cyl', 0.42, 0.42, 0.04, 24], at: [-1.55, 3.15, 0.16] };
export const TEXT_LINES: BillboardRepeat = { shape: ['box', 2.6, 0.18, 0.02], at: [[0.55, 3.45, 0.15], [0.55, 2.95, 0.15]] };
/** The catwalk ledge under the panel, the lamp arms rising from its front edge and the lamp heads on them. */
export const CATWALK: BillboardPart = { shape: ['box', 5, 0.08, 0.7], at: [0, 2.1, 0.45] };
export const LAMP_ARMS: BillboardRepeat = { shape: ['box', 0.05, 0.5, 0.05], at: [[-1.3, 2.39, 0.75], [1.3, 2.39, 0.75]] };
export const LAMPS: BillboardRepeat = { shape: ['box', 0.3, 0.14, 0.22], at: [[-1.3, 2.7, 0.68], [1.3, 2.7, 0.68]] };

/** The lamps' glow at rest and while an agent is at the billboard. */
export const LAMP_GLOW = { idle: 0.6, busy: 1.3 } as const;

/** A measured part as the kit's solid: both stand round the same middle. */
function solid(c: LandmarkPaint, shape: Shape, at: Triple, r = 0): LandmarkPart {
    const [, a, b, h = 0] = shape as readonly [string, number, number, number?];
    return shape[0] === 'cyl' ? cyl(c, at[0], at[1] - h / 2, at[2], b, h, a) : boxRound(c, [a, b, h], at, r);
}

const [, LOGO_RADIUS, , LOGO_DEPTH] = LOGO.shape as readonly [string, number, number, number];
const LOGO_BACK = LOGO.at[2] - LOGO_DEPTH / 2;

export const SOLIDS: readonly LandmarkPart[] = [
    ...slab('orange', 5, 1.9, 0.14),
    ...each(FOOTINGS.at, (at) => solid('dark', FOOTINGS.shape, at)),
    ...each(POSTS.at, (at) => solid('steel', POSTS.shape, at, 0.06)),
    // Braces behind the panel, from the foot of each post to its head.
    ...each(SIDES, (side) => box('trim', side * 1.6, 0.14, -0.72, 0.1, 2.6, 0.1, { rx: 0.25 })),
    solid('dark', FRAME.shape, FRAME.at, 0.08), box('!orange', 0, 2.27, 0.11, 5.02, 2.26, 0.02),
    solid('white', FACE.shape, FACE.at),
    solid('orange', BAND.shape, BAND.at),
    ...each([0, 1, 2], (i) => cyl('white', -2.2 + i * 0.22, 4.2, 0.155, 0.06, 0.02, 0.06, 16, { rx: QUARTER })),
    cyl('blue', LOGO.at[0], LOGO.at[1], LOGO_BACK, LOGO_RADIUS, LOGO_DEPTH, LOGO_RADIUS, 32, { rx: QUARTER }),
    cyl('white', LOGO.at[0], LOGO.at[1], LOGO_BACK, LOGO_RADIUS * 0.5, LOGO_DEPTH + 0.015, LOGO_RADIUS * 0.5, 24, { rx: QUARTER }),
    ...each(TEXT_LINES.at, (at, i) => solid(i ? 'steel' : 'slate', TEXT_LINES.shape, at)),
    ...each([0.16, 0.26, 0.2, 0.36], (height, i) => box(i === 3 ? 'orange' : 'teal', -0.5 + i * 0.32, 2.44, 0.155, 0.22, height, 0.03)),
    solid('steel', CATWALK.shape, CATWALK.at),
    // The catwalk's rail.
    box('pale', 0, 2.5, 0.78, 5, 0.04, 0.04), ...each([-2.45, 0, 2.45], (x) => box('pale', x, 2.14, 0.78, 0.04, 0.38, 0.04)),
    ...each(LAMP_ARMS.at, (at) => solid('dark', LAMP_ARMS.shape, at)),
    ...each(SIDES, (side) => ball('!red', side * 2.5, 4.68, 0, 0.07)),
];

export function Billboard({ tones: t, busy }: LandmarkProps) {
    return <>
        <MergedSolids name="billboard" solids={SOLIDS} tones={t} shadow="both" />
        <Repeat shape={LAMPS.shape} color={t.yellow} at={LAMPS.at} shadow="none"
            surface={{ emissive: t.yellow, emissiveIntensity: busy ? LAMP_GLOW.busy : LAMP_GLOW.idle }} />
    </>;
}
