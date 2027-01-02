/**
 * A kiosk as solids (the mockup's: a body on a post, a screen on both faces): what of it stands still and takes the light, and its
 * lights, which shine brighter while an agent is there. Every kiosk draws the same two lists. Design units. Pure.
 */

import type { KioskTones } from '../landmarks/landmarkTones';
import { SIDES, solidKit } from '../solids/solidKit';
import type { Solid } from '../solids/solidModel';
import { KIOSK } from './kioskLayout';

export type KioskTone = keyof KioskTones | 'light';

const { box, each } = solidKit<KioskTone, KioskTone>((tone) => tone);

const { width, height, depth, bodyY, post, postHeight, screenWidth, screenHeight } = KIOSK;
const FOOT = bodyY - height / 2, TOP = bodyY + height / 2;
/** The frame round each screen stands this far off the body, so the screen lies inside it. */
const FRAME = 0.05;
const faceZ = depth / 2 + FRAME / 2, screenFoot = bodyY - screenHeight / 2;

export const KIOSK_BODY: readonly Solid<KioskTone>[] = [
    box('post-', 0, 0, 0, 2.2, 0.1, 1, { r: 0.3 }), box('post', 0, 0.14, 0, 2.1, 0.05, 0.9, { r: 0.28 }),
    box('post', 0, 0, 0, post, postHeight, post, { r: 0.08 }),
    ...each(SIDES, (side) => box('post-', side * 0.55, 0.1, 0, 0.12, FOOT - 0.05, 0.2, { r: 0.05 })),
    box('body', 0, FOOT, 0, width, height, depth, { r: 0.16 }),
    ...each(SIDES, (side) => [
        ...each([screenFoot - FRAME, screenFoot + screenHeight], (y) => box('post-', 0, y, side * faceZ, screenWidth + FRAME * 2, FRAME, FRAME)),
        ...each(SIDES, (end) => box('post-', end * (screenWidth + FRAME) / 2, screenFoot, side * faceZ, FRAME, screenHeight, FRAME)),
    ]),
];

/** A rim round the foot, a bar along the top and a line under each screen. */
export const KIOSK_LIGHTS: readonly Solid<KioskTone>[] = [
    box('light', 0, 0.1, 0, 2.24, 0.04, 1.04, { r: 0.32 }),
    box('light', 0, TOP, 0, screenWidth, 0.06, 0.16, { r: 0.06 }),
    ...each(SIDES, (side) => box('light', 0, FOOT + 0.05, side * faceZ, screenWidth, 0.04, FRAME)),
];

/** How bright the lights are at rest and while an agent is at the kiosk. */
export const KIOSK_GLOW = { idle: 0.35, busy: 1.2 } as const;
