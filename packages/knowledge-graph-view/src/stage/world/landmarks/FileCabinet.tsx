/**
 * Files (the canvas's project files and uploads): a tall three-drawer filing cabinet on a low pad, its top drawer slid
 * half open with sheets and folders standing out of it, beside a short stack of folders. While an agent is here the
 * open drawer's sheets glow.
 */

import { Part, Repeat } from './parts';
import { boxShape as box } from '../worldShapes';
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

export function FileCabinet({ tones: t, busy }: LandmarkProps) {
    const sheetGlow = busy ? { emissive: t.glass, emissiveIntensity: 0.5 } : undefined;
    return <>
        <Part shape={box(S.pad)} color={t.pad} at={PAD_AT} shadow="receive" />
        <Part shape={box(S.body)} color={t.steel} at={BODY_AT} />
        <Repeat shape={box(S.front)} color={t.trim} at={DRAWER_FRONTS} />
        <Part shape={box(S.drawer)} color={t.trim} at={OPEN_DRAWER_AT} />
        <Part shape={box(S.front)} color={t.trim} at={OPEN_FRONT_AT} />
        <Repeat shape={box(S.handle)} color={t.dark} at={HANDLES} />
        <Repeat shape={box(S.sheet)} color={t.white} at={SHEETS} surface={sheetGlow} />
        <Repeat shape={box(S.folder)} color={t.yellow} at={FOLDER_STACK} yaw={FOLDER_YAW} />
    </>;
}
