/**
 * The whiteboard easel (Miro boards; connected online whiteboards): a large white board on an A-frame easel (two front
 * legs, one back leg), coloured sticky notes in the agent palette on its face and a marker tray along its bottom edge.
 * It stands on a lit slab; the face glows faintly while an agent works there.
 */

import { MergedSolids } from '../solids/MergedSolids';
import { Part } from './parts';
import { box, boxRound, cyl, each, QUARTER, slab, type LandmarkPart } from './landmarkKit';
import type { Triple } from './landmarkSites';
import type { LandmarkProps } from './types';

/** The board: its centre height, frame size and the white face inset in it (mockup units). */
export const BOARD = { y: 3, width: 4.4, height: 2.8, depth: 0.1, faceWidth: 4.2, faceHeight: 2.6, faceZ: 0.06 } as const;
/** A sticky note's side; notes sit just proud of the face. */
export const NOTE_SIZE = 0.5;
const NOTE_Z = 0.095;

const note = (x: number, y: number): Triple => [x, y, NOTE_Z];
/** The notes, grouped by colour. */
export const NOTES = {
    yellow: [note(-1.5, 3.8), note(-0.2, 2.3), note(1.4, 3.2)],
    blue: [note(-0.85, 3.8), note(1.4, 2.3)],
    teal: [note(-1.5, 2.3), note(0.6, 3.85)],
    violet: [note(-0.85, 3.05), note(0.55, 2.75)],
} as const satisfies Record<string, readonly Triple[]>;

/** The front legs stand just behind the board; the back leg leans in to meet its top. */
export const LEG = { width: 0.14, length: 4.6 } as const;
export const FRONT_LEGS: Triple[] = [[-1.7, LEG.length / 2, -0.15], [1.7, LEG.length / 2, -0.15]];
export const BACK_LEG = { at: [0, 2.1, -1.2] as Triple, tilt: 0.45 } as const;

/** The marker tray under the board's bottom edge, and the markers lying in it. */
export const TRAY = { at: [0, 1.55, 0.15] as Triple, width: 4.2, height: 0.1, depth: 0.35 } as const;
export const MARKER = { radius: 0.05, length: 0.4, y: 1.65, z: 0.18, xs: [-1.2, -0.6, 0.9] } as const;

/** The landmark's allowed footprint and height. */
export const ENVELOPE = { width: 6, depth: 6, height: 5 } as const;

/** A note with the darker strip it sticks by. */
const stuck = (tone: keyof typeof NOTES, at: Triple): LandmarkPart[] => [
    boxRound(tone, [NOTE_SIZE, NOTE_SIZE, 0.03], at), boxRound(`${tone}-`, [NOTE_SIZE, 0.1, 0.01], [at[0], at[1] + NOTE_SIZE / 2 - 0.05, at[2] + 0.015]),
];

const [BACK_X, BACK_Y, BACK_Z] = BACK_LEG.at;

export const SOLIDS: readonly LandmarkPart[] = [
    ...slab('violet', 4.6, 2.9, 0.1, 0, -0.95),
    ...each(FRONT_LEGS, (at) => boxRound('trim', [LEG.width, LEG.length, LEG.width], at, 0.05)),
    box('trim', 0, 0.9, -0.15, 3.3, 0.1, 0.08),
    // The back leg leans from its foot.
    box('trim', BACK_X, BACK_Y - Math.cos(BACK_LEG.tilt) * LEG.length / 2, BACK_Z - Math.sin(BACK_LEG.tilt) * LEG.length / 2,
        LEG.width, LEG.length, LEG.width, { r: 0.05, rx: BACK_LEG.tilt }),
    boxRound('dark', [BOARD.width, BOARD.height, BOARD.depth], [0, BOARD.y, 0], 0.05),
    // A line of light round the face.
    boxRound('!violet', [BOARD.faceWidth + 0.08, BOARD.faceHeight + 0.08, 0.02], [0, BOARD.y, 0.055]),
    ...NOTES.yellow.flatMap((at) => stuck('yellow', at)), ...NOTES.blue.flatMap((at) => stuck('blue', at)),
    ...NOTES.teal.flatMap((at) => stuck('teal', at)), ...NOTES.violet.flatMap((at) => stuck('violet', at)),
    boxRound('trim', [TRAY.width, TRAY.height, TRAY.depth], TRAY.at, 0.08),
    // The markers lie along the tray.
    ...each(['red', 'blue', 'green'] as const, (tone, i) =>
        cyl(tone, MARKER.xs[i]! + MARKER.length / 2, MARKER.y, MARKER.z, MARKER.radius, MARKER.length, MARKER.radius, 12, { rz: QUARTER })),
];

export function WhiteboardEasel({ tones: t, busy }: LandmarkProps) {
    return <>
        <MergedSolids name="easel" solids={SOLIDS} tones={t} shadow="both" />
        <Part shape={['box', BOARD.faceWidth, BOARD.faceHeight, 0.04]} color={t.white} at={[0, BOARD.y, BOARD.faceZ]}
            surface={busy ? { emissive: t.white, emissiveIntensity: 0.25 } : undefined} />
    </>;
}
