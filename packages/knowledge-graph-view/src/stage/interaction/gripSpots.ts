/**
 * Where the grips of the selected object stand on the screen, for the action bar to keep clear of them. The grips (the field's) and
 * the bar (the interaction layer's) draw in different React roots, so they meet here, on the stage's bus. What is published is the
 * grips' own placing, asked at the frame that is drawn: whichever of the two is first works it out and the other reads the same
 * answer, so they never disagree about the camera. The same object back means that no grip moved.
 */

import type { Projector } from '@builderforce/stage3d/kit';
import type { StageBus } from '../anchor/stageBus';

export interface GripSpots {
    /** A grip's side (px). */
    size: number;
    /** The centres of the grips shown this frame (px in the stage's box). */
    at: readonly { x: number; y: number }[];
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

const NONE: GripSpots = { size: 0, at: [] };

/** The grips of the object `key` in this projection; none while it shows none. */
export function gripSpotsOf(bus: StageBus, key: string, projector: Projector): GripSpots {
    const entry = SPOTS.get(bus);
    return entry?.key === key ? entry.read(projector) : NONE;
}
