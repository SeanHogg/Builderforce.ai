/**
 * The whiteboard easel (Miro boards; connected online whiteboards): a large white board on an A-frame easel (two front
 * legs, one back leg), coloured sticky notes in the agent palette on its face and a marker tray along its bottom edge.
 * The notes are one instanced draw per colour; the face glows faintly while an agent works there.
 */

import { Part, Repeat } from './parts';
import type { Shape } from '../worldShapes';
import type { Triple } from './landmarkSites';
import type { LandmarkProps } from './types';

/** The board: its centre height, frame size and the white face inset in it (mockup units). */
export const BOARD = { y: 3, width: 4.4, height: 2.8, depth: 0.1, faceWidth: 4.2, faceHeight: 2.6, faceZ: 0.06 } as const;
/** A sticky note's side; notes sit just proud of the face. */
export const NOTE_SIZE = 0.5;
const NOTE_Z = 0.095;
const NOTE: Shape = ['box', NOTE_SIZE, NOTE_SIZE, 0.03];

const note = (x: number, y: number): Triple => [x, y, NOTE_Z];
/** The notes, grouped by colour (one Repeat each). */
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
const MARKER_TURN: Triple = [0, 0, Math.PI / 2];

/** The landmark's allowed footprint and height. */
export const ENVELOPE = { width: 6, depth: 6, height: 5 } as const;

export function WhiteboardEasel({ tones: t, busy }: LandmarkProps) {
    const marker = (i: number): Triple => [MARKER.xs[i], MARKER.y, MARKER.z];
    const markerShape: Shape = ['cyl', MARKER.radius, MARKER.radius, MARKER.length, 10];
    return <>
        <Repeat shape={['box', LEG.width, LEG.length, LEG.width]} color={t.trim} at={FRONT_LEGS} />
        <Part shape={['box', LEG.width, LEG.length, LEG.width]} color={t.trim} at={BACK_LEG.at} rotation={[BACK_LEG.tilt, 0, 0]} />
        <Part shape={['box', BOARD.width, BOARD.height, BOARD.depth]} color={t.dark} at={[0, BOARD.y, 0]} />
        <Part shape={['box', BOARD.faceWidth, BOARD.faceHeight, 0.04]} color={t.white} at={[0, BOARD.y, BOARD.faceZ]}
            surface={busy ? { emissive: t.white, emissiveIntensity: 0.25 } : undefined} />
        <Repeat shape={NOTE} color={t.yellow} at={NOTES.yellow} />
        <Repeat shape={NOTE} color={t.blue} at={NOTES.blue} />
        <Repeat shape={NOTE} color={t.teal} at={NOTES.teal} />
        <Repeat shape={NOTE} color={t.violet} at={NOTES.violet} />
        <Part shape={['box', TRAY.width, TRAY.height, TRAY.depth]} color={t.trim} at={TRAY.at} />
        <Part shape={markerShape} color={t.red} at={marker(0)} rotation={MARKER_TURN} />
        <Part shape={markerShape} color={t.blue} at={marker(1)} rotation={MARKER_TURN} />
        <Part shape={markerShape} color={t.green} at={marker(2)} rotation={MARKER_TURN} />
    </>;
}
