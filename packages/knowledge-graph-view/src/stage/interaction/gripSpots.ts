/**
 * Where the grips of the selection stand on the screen, for the action bar and every other object's badge and grip to keep clear of
 * them. The field's grips, the room pieces' and the bar draw in different React roots, so they meet here, on the stage's bus. What is
 * published is the grips' own placing, asked at the frame that is drawn: whichever is first works it out and the others read the same
 * answer, so they never disagree about the camera. The same object back means that no grip moved.
 */

import { useLayoutEffect, useRef, useState, type RefObject } from 'react';
import type { Projector } from '@builderforce/stage3d/kit';
import type { StageBus } from '../anchor/stageBus';
import { gripsMeet, type ScreenPoint } from '../world/field/fieldScreen';
import { SignSizes } from '../world/signs/signFrame';

/** A grip's side until one has been measured. */
export const GRIP_PX = 32;

export interface GripSpots {
    /** A grip's side (px). */
    size: number;
    /** The centres of the grips shown this frame (px in the stage's box). */
    at: readonly ScreenPoint[];
}

type Read = (projector: Projector) => GripSpots;

const SPOTS = new WeakMap<StageBus, { key: string; read: Read }>();

/** Published while `key` shows its grips; returns the withdrawal. Both ask for a frame, so the bar moves with them. */
export function publishGripSpots(bus: StageBus, key: string, read: Read): () => void {
    const entry = { key, read };
    SPOTS.set(bus, entry);
    bus.invalidate();
    return () => {
        if (SPOTS.get(bus) !== entry) return;
        SPOTS.delete(bus);
        bus.invalidate();
    };
}

export const NONE: GripSpots = { size: 0, at: [] };

/** The grips of the object `key` in this projection; none while it shows none. */
export function gripSpotsOf(bus: StageBus, key: string, projector: Projector): GripSpots {
    const entry = SPOTS.get(bus);
    return entry?.key === key ? entry.read(projector) : NONE;
}

/** The grips of the selection, whatever it is (one object, several, a piece of the room). */
export const selectedGripSpots = (bus: StageBus, projector: Projector): GripSpots => SPOTS.get(bus)?.read(projector) ?? NONE;

/** Would a grip `side` px wide at `point` lie on one of these? What is not selected gives way: its grip then `yields` (`putGrip`). */
export const liesOnGrips = ({ at, size }: GripSpots, point: ScreenPoint, side: number): boolean => at.some((grip) => gripsMeet(grip, point, (size + side) / 2));

/** Puts a grip at its point; without one it is off the page. One that `yields` is clipped away until the keyboard is on it (interaction.css). */
export function putGrip(el: HTMLElement, point: ScreenPoint | null, yields: boolean): void {
    el.hidden = !point;
    if (!point) return;
    el.toggleAttribute('data-yields', yields);
    el.style.left = `${Math.round(point.x)}px`;
    el.style.top = `${Math.round(point.y)}px`;
}

/**
 * What both kinds of grip (the field's, the room pieces') do alike: their sizes, measured once a commit and never per frame, and
 * `read` published while `key` shows the selection's grips (null: it shows none).
 */
export function useGripSpots(bus: StageBus, els: RefObject<Map<string, HTMLElement>>, key: string | null, read: Read): SignSizes {
    const [sizes] = useState(() => new SignSizes());
    const latest = useRef(read);
    useLayoutEffect(() => {
        latest.current = read;
        sizes.refresh(els.current.values());
    });
    useLayoutEffect(() => (key === null ? undefined : publishGripSpots(bus, key, (projector) => latest.current(projector))), [bus, key]);
    return sizes;
}
