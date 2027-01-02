/**
 * Files (the canvas's project files and uploads): a tall three-drawer filing cabinet on a low pad, its top drawer slid
 * half open with sheets and tabbed folders standing out of it, beside a short stack of folders, on a lit slab. While an agent is here the
 * open drawer's sheets glow.
 */

import { MergedSolids } from '../solids/MergedSolids';
import { Repeat } from './parts';
import { box, cyl, each, slab, type LandmarkPaint, type LandmarkPart } from './landmarkKit';
import { boxShape } from '../worldShapes';
import type { Triple } from './landmarkSites';
import type { LandmarkProps } from './types';

/** Box sizes, `[width, height, depth]` in mockup units (the test keeps every part inside the 6×6×5 envelope). */
export const FILE_CABINET_SIZES = {
    pad: [5, 0.1, 4],
    body: [1.6, 3.6, 1.3],
    front: [1.4, 1.0, 0.08],
    handle: [0.5, 0.1, 0.1],
    drawer: [1.4, 0.9, 1.0],
    sheet: [1.2, 0.5, 0.03],
    folder: [1.3, 0.12, 1.0],
} as const satisfies Record<string, Readonly<Triple>>;

const CABINET_X = -0.6;
const BODY_FRONT_Z = 0.65;
/** The open (top) drawer's centre height and how far it slides out. */
const OPEN_Y = 3.05;
const OPEN_DRAWER_Z = 0.95;

export const PAD_AT: Triple = [0, 0.05, 0];
export const BODY_AT: Triple = [CABINET_X, 1.9, 0];
/** The two closed drawer fronts, flush with the cabinet's face. */
export const DRAWER_FRONTS: readonly Triple[] = [0.75, 1.9].map((y) => [CABINET_X, y, BODY_FRONT_Z + 0.04]);
/** The open drawer's box and its front plate. */
export const OPEN_DRAWER_AT: Triple = [CABINET_X, OPEN_Y, OPEN_DRAWER_Z];
export const OPEN_FRONT_AT: Triple = [CABINET_X, OPEN_Y, OPEN_DRAWER_Z + 0.54];
/** One handle per drawer: the two closed ones and the open one. */
export const HANDLES: readonly Triple[] = [
    ...DRAWER_FRONTS.map(([x, y, z]): Triple => [x, y + 0.25, z + 0.09]),
    [CABINET_X, OPEN_Y + 0.25, OPEN_DRAWER_Z + 0.63],
];
/** Paper sheets standing up out of the open drawer. */
export const SHEETS: readonly Triple[] = [0.7, 0.95, 1.2].map((z, i) => [CABINET_X + (i - 1) * 0.05, OPEN_Y + 0.5, z]);
/** The short stack of folders beside the cabinet, each turned a little. */
export const FOLDER_STACK: readonly Triple[] = [0, 1, 2, 3].map((i) => [1.4, 0.16 + i * 0.13, 0.4]);
const FOLDER_YAW: readonly number[] = [0, 0.18, -0.12, 0.3];
/** The tallest point any part reaches (the sheets' tops). */
export const FILE_CABINET_TOP = OPEN_Y + 0.5 + FILE_CABINET_SIZES.sheet[1] / 2;

const S = FILE_CABINET_SIZES;

/** A box of this size round this middle. */
const sized = (c: LandmarkPaint, [w, h, d]: Readonly<Triple>, [x, y, z]: Readonly<Triple>, r = 0, turn = 0): LandmarkPart => box(c, x, y - h / 2, z, w, h, d, { r, ry: turn });

/** The open drawer's sheets while an agent is here. */
const sheetGlow = (light: string) => ({ emissive: light, emissiveIntensity: 0.5 });

const SOLIDS: readonly LandmarkPart[] = [
    ...slab('yellow', S.pad[0], S.pad[2], S.pad[1]),
    sized('steel', S.body, BODY_AT, 0.1),
    box('dark', CABINET_X, 0.1, 0, 1.44, 0.12, 1.14), box('pale', CABINET_X, 3.7, 0, 1.66, 0.08, 1.36, { r: 0.12 }),
    sized('trim-', S.drawer, OPEN_DRAWER_AT),
    ...each([...DRAWER_FRONTS, OPEN_FRONT_AT], (at) => [
        sized('pale', S.front, at, 0.03),
        // The drawer's label, and a thin line of light under it.
        box('white', at[0], at[1] - 0.02, at[2] + 0.04, 0.5, 0.2, 0.03), box('!yellow', at[0], at[1] - 0.34, at[2] + 0.04, 1.1, 0.04, 0.02),
    ]),
    ...each(HANDLES, (at) => sized('dark', S.handle, at, 0.04)),
    // The tabs of the folders in the open drawer.
    ...each(['blue', 'green', 'violet'] as const, (tone, i) => box(tone, CABINET_X - 0.4 + i * 0.4, OPEN_Y + 0.72, 0.62 + i * 0.25, 0.3, 0.1, 0.03)),
    ...each(FOLDER_STACK, (at, i) => [sized('yellow', S.folder, at, 0.05, FOLDER_YAW[i]), box('white', at[0], at[1] - 0.03, at[2], 1.24, 0.06, 1.03, { ry: FOLDER_YAW[i]! })]),
    cyl('pale', 1.5, 0.66, 0.35, 0.13, 0.3, 0.15, 20), cyl('dark', 1.5, 0.95, 0.35, 0.12, 0.012, 0.12, 20),
];

export function FileCabinet({ tones: t, busy }: LandmarkProps) {
    return <>
        <MergedSolids name="files" solids={SOLIDS} tones={t} shadow="both" />
        <Repeat shape={boxShape(S.sheet)} color={t.white} at={SHEETS} surface={busy ? sheetGlow(t.glass) : undefined} />
    </>;
}
